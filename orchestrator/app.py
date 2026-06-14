from __future__ import annotations

import asyncio
import json
import logging
import os
import time
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, AsyncIterator, Dict

import httpx
from fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse
from fastapi.templating import Jinja2Templates
from pymongo.errors import DuplicateKeyError

from . import db
from . import worker_client
from .audit import AuditLog
from .auth import (
    generate_api_key,
    get_current_user,
    hash_password,
    verify_password,
)
from .api.infer import build_router as build_infer_router
from .api.openai_compat import build_router as build_openai_compat_router
from .models import (
    AuthResponse,
    LoginRequest,
    MeResponse,
    NodeRegisterRequest,
    NodeRegisterResponse,
    PoolAddNodesRequest,
    PoolCreateRequest,
    PoolInitializeRequest,
    RegisterRequest,
    node_to_response,
    pool_to_response,
)


logger = logging.getLogger("dis-com.orchestrator")
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


# Models a pool can serve. A pool maps a model name to a single worker/node
# (optionally with a delegate peer). No layer-sharding across nodes.
SUPPORTED_MODELS: list[str] = [
    "Qwen/Qwen2.5-0.5B-Instruct",
    "Qwen/Qwen2.5-1.5B-Instruct",
    "Qwen/Qwen2.5-3B-Instruct",
    "Qwen/Qwen3-4B-Instruct-2507",
    "microsoft/Phi-3-mini-4k-instruct",
    "HuggingFaceTB/SmolLM2-1.7B-Instruct",
]

WORKER_TIMEOUT_DEFAULT = 30.0
WORKER_TIMEOUT_LOAD = 600.0
WORKER_TIMEOUT_INFO = 3.0
HEALTHCHECK_INTERVAL_S = 10.0


def _now() -> datetime:
    return datetime.now(timezone.utc)


async def _poll_node(http: httpx.AsyncClient, node: dict) -> None:
    obj_id = node["_id"]
    worker_url = node.get("worker_url") or ""
    if not worker_url:
        return
    url = worker_url.rstrip("/") + "/info"
    try:
        r = await http.get(url, timeout=WORKER_TIMEOUT_INFO)
        r.raise_for_status()
        info = r.json()
    except Exception as exc:
        logger.warning("healthcheck failed for %s @ %s: %s", node.get("node_id"), url, exc)
        await db.nodes().update_one(
            {"_id": obj_id},
            [
                {"$set": {"fail_count": {"$add": [{"$ifNull": ["$fail_count", 0]}, 1]}}},
                {
                    "$set": {
                        "status": {
                            "$cond": [
                                {"$gte": ["$fail_count", 3]},
                                "unhealthy",
                                "$status",
                            ]
                        }
                    }
                },
            ],
        )
        return

    model = info.get("model")
    loaded = bool(info.get("loaded"))
    if loaded:
        new_status = "loaded"
    elif model is not None:
        new_status = "configured"
    else:
        new_status = "registered"

    await db.nodes().update_one(
        {"_id": obj_id},
        {
            "$set": {
                "last_seen": _now(),
                "fail_count": 0,
                "model": model,
                "status": new_status,
            }
        },
    )


async def _reconcile_pool_loaded() -> None:
    """If any member of a 'loaded' pool isn't in the DB, flip pool.loaded back to false."""
    cursor = db.pools().find({"loaded": True})
    async for pool in cursor:
        owner = pool["owner_username"]
        node_ids = pool.get("node_ids") or []
        if not node_ids:
            continue
        members = await db.nodes().find(
            {"owner_username": owner, "node_id": {"$in": node_ids}}
        ).to_list(length=10)
        # Only auto-unload when a member is *missing* from the DB. Per-poll
        # transient failures (status=unhealthy) shouldn't yank the pool out from
        # under in-flight inferences — `/unload` is the explicit owner action.
        if len(members) < len(node_ids):
            await db.pools().update_one(
                {"_id": pool["_id"]},
                {"$set": {"loaded": False, "updated_at": _now()}},
            )


async def healthcheck_loop(app: FastAPI) -> None:
    http: httpx.AsyncClient = app.state.http
    while True:
        try:
            nodes_list = await db.nodes().find({}).to_list(length=10_000)
            await asyncio.gather(
                *[_poll_node(http, n) for n in nodes_list],
                return_exceptions=True,
            )
            await _reconcile_pool_loaded()
        except asyncio.CancelledError:
            raise
        except Exception:
            logger.exception("healthcheck loop iteration failed")
        await asyncio.sleep(HEALTHCHECK_INTERVAL_S)


# ---------------------------------------------------------------------------
# Worker dispatch (Task 6).
#
# Inference is dispatched to the Node QVAC worker over HTTP via
# orchestrator/worker_client.py. A module-level AuditLog records a structured
# entry per dispatch (TTFT, token counts, throughput) for the dashboard.
# ---------------------------------------------------------------------------
audit = AuditLog(path=os.environ.get("AUDIT_LOG_PATH", "logs/orchestrator.jsonl"))


def _pool_target(pool: dict, body: dict | None = None) -> str:
    """Best-effort classification of where a dispatch is served."""
    if pool.get("delegate_peer_id") or (body or {}).get("delegate"):
        return "delegate"
    return "local"


async def run_inference(*, pool: dict, body: dict) -> dict:
    """Non-streaming dispatch with audit logging."""
    request_id = uuid.uuid4().hex
    result = await worker_client.run_inference(pool=pool, body=body)
    audit.record(
        event="inference",
        request_id=request_id,
        pool=pool.get("name"),
        target=_pool_target(pool, body),
        tokens_in=result.get("tokens_in", 0),
        tokens_out=result.get("tokens_out", 0),
        ttft_ms=None,
        tokens_per_sec=None,
    )
    return result


async def run_inference_stream(
    *, pool: dict, body: dict, request_id: str
) -> AsyncIterator[Dict[str, Any]]:
    """Streaming dispatch wrapper that times TTFT and audits on completion."""
    started = time.monotonic()
    first_token_at: float | None = None
    tokens_in = 0
    tokens_out = 0
    target = _pool_target(pool, body)

    try:
        async for ev in worker_client.run_inference_stream(
            pool=pool, body=body, request_id=request_id
        ):
            event = ev.get("event")
            if event == "token" and first_token_at is None:
                first_token_at = time.monotonic()
            if event == "token":
                tokens_out += 1
            elif event == "meta":
                tokens_in = ev.get("tokens_in", tokens_in)
            elif event == "done":
                tokens_in = ev.get("tokens_in", tokens_in)
                tokens_out = ev.get("tokens_out", tokens_out)
            yield ev
    finally:
        elapsed = time.monotonic() - started
        ttft_ms = round((first_token_at - started) * 1000, 2) if first_token_at else None
        tps = round(tokens_out / elapsed, 2) if elapsed > 0 and tokens_out else None
        audit.record(
            event="inference",
            request_id=request_id,
            pool=pool.get("name"),
            target=target,
            tokens_in=tokens_in,
            tokens_out=tokens_out,
            ttft_ms=ttft_ms,
            tokens_per_sec=tps,
        )


@asynccontextmanager
async def lifespan(app: FastAPI):
    database = await db.init_db()
    app.state.http = httpx.AsyncClient(timeout=WORKER_TIMEOUT_DEFAULT)

    # Native inference routes — pool resolution + worker dispatch (Task 6).
    app.include_router(
        build_infer_router(
            run_inference=run_inference,
            run_inference_stream=run_inference_stream,
            load_pool=_load_pool_for_infer,
            http=app.state.http,
        ),
    )

    # OpenAI-compatible shim. Resolves a pool by name on each call, then delegates
    # to the same worker pipeline used by the native /pools/{name}/infer routes.
    async def _openai_load_pool(pool_name: str) -> dict | None:
        return await db.pools().find_one({"name": pool_name, "loaded": True})

    async def _openai_run(*, pool_name, prompt, max_tokens, temperature=0.7, **_):
        pool = await _openai_load_pool(pool_name)
        if pool is None:
            raise HTTPException(404, f"no loaded pool named {pool_name!r}")
        data = await run_inference(pool=pool, body={
            "prompt": prompt, "max_tokens": max_tokens, "temperature": temperature,
        })
        tokens_out = int(data.get("tokens_out") or 0)
        return {
            "output": data.get("output") or "",
            "tokens_in": int(data.get("tokens_in") or 0),
            "tokens_out": tokens_out,
            "hit_max": bool(data.get("hit_max", tokens_out >= max_tokens)),
        }

    async def _openai_stream(*, pool_name, prompt, max_tokens, temperature=0.7, **_):
        pool = await _openai_load_pool(pool_name)
        if pool is None:
            raise HTTPException(404, f"no loaded pool named {pool_name!r}")
        request_id = uuid.uuid4().hex
        tokens_out = 0
        async for ev in run_inference_stream(pool=pool, body={
            "prompt": prompt, "max_tokens": max_tokens, "temperature": temperature,
        }, request_id=request_id):
            if ev.get("event") == "token":
                tok = ev.get("delta") or ev.get("token") or ""
                if tok:
                    tokens_out += 1
                    yield {"token": tok}
            elif ev.get("event") == "done":
                yield {
                    "done": True,
                    "tokens_in": int(ev.get("tokens_in") or 0),
                    "tokens_out": int(ev.get("tokens_out") or ev.get("tokens") or tokens_out),
                }

    app.include_router(build_openai_compat_router(
        db=db.get_db(),
        run_inference=_openai_run,
        stream_inference=_openai_stream,
    ))

    task = asyncio.create_task(healthcheck_loop(app), name="healthcheck-loop")
    try:
        yield
    finally:
        task.cancel()
        try:
            await task
        except (asyncio.CancelledError, Exception):
            pass
        await app.state.http.aclose()
        await db.close_db()


app = FastAPI(title="dis-com orchestrator", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

TEMPLATES_DIR = Path(__file__).parent / "templates"
templates = Jinja2Templates(directory=str(TEMPLATES_DIR))


@app.get("/health")
async def health():
    return {"ok": True}


@app.get("/api/models")
async def api_models():
    return {"models": list(SUPPORTED_MODELS)}


@app.get("/", response_class=HTMLResponse)
async def index(request: Request):
    return templates.TemplateResponse("index.html", {"request": request})


@app.post("/auth/register", response_model=AuthResponse)
async def auth_register(body: RegisterRequest):
    api_key = generate_api_key()
    doc = {
        "username": body.username,
        "password_hash": hash_password(body.password),
        "api_key": api_key,
        "created_at": _now(),
    }
    try:
        await db.users().insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(status.HTTP_409_CONFLICT, "Username already exists.")
    return AuthResponse(username=body.username, api_key=api_key)


@app.post("/auth/login", response_model=AuthResponse)
async def auth_login(body: LoginRequest):
    user = await db.users().find_one({"username": body.username})
    if user is None or not verify_password(body.password, user["password_hash"]):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid credentials.")
    return AuthResponse(username=user["username"], api_key=user["api_key"])


@app.get("/auth/me", response_model=MeResponse)
async def auth_me(user: dict = Depends(get_current_user)):
    return MeResponse(username=user["username"])


@app.post("/nodes/register", response_model=NodeRegisterResponse)
async def nodes_register(
    body: NodeRegisterRequest,
    user: dict = Depends(get_current_user),
):
    owner = user["username"]
    existing = await db.nodes().find_one({"owner_username": owner, "node_id": body.node_id})

    update = {
        "ip_address": body.ip_address,
        "axl_peer_id": body.axl_peer_id,
        "axl_ipv6": body.axl_ipv6,
        "worker_url": body.worker_url,
        "status": "registered",
        "fail_count": 0,
        "last_seen": None,
    }
    if existing is None:
        update.update({
            "owner_username": owner,
            "node_id": body.node_id,
            "registered_at": _now(),
            "pool_name": None,
            "model": None,
        })
        try:
            await db.nodes().insert_one(update)
        except DuplicateKeyError:
            raise HTTPException(status.HTTP_409_CONFLICT, "Node already registered.")
    else:
        await db.nodes().update_one({"_id": existing["_id"]}, {"$set": update})

    logger.info("registered node %s @ %s for user=%s", body.node_id, body.worker_url, owner)
    return NodeRegisterResponse(ok=True, owner=owner)


@app.get("/nodes")
async def nodes_list(user: dict = Depends(get_current_user)):
    docs = await db.nodes().find({"owner_username": user["username"]}).to_list(length=10_000)
    return [node_to_response(d) for d in docs]


async def _owned_node(node_id: str, user: dict) -> dict:
    doc = await db.nodes().find_one({"owner_username": user["username"], "node_id": node_id})
    if doc is None:
        raise HTTPException(404, f"node {node_id!r} not found")
    return doc


@app.get("/nodes/{node_id}")
async def nodes_get(node_id: str, user: dict = Depends(get_current_user)):
    return node_to_response(await _owned_node(node_id, user))


@app.delete("/nodes/{node_id}")
async def nodes_delete(node_id: str, user: dict = Depends(get_current_user)):
    doc = await _owned_node(node_id, user)
    if doc.get("pool_name"):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            f"node is currently in pool {doc['pool_name']!r}; remove from pool first.",
        )
    await db.nodes().delete_one({"_id": doc["_id"]})
    return {"ok": True}


async def _owned_pool(name: str, user: dict) -> dict:
    pool = await db.pools().find_one({"owner_username": user["username"], "name": name})
    if pool is None:
        raise HTTPException(404, f"pool {name!r} not found")
    return pool


def _split_results(results: list[tuple[str, dict | Exception]]) -> tuple[dict, list[dict]]:
    acks: dict[str, dict] = {}
    errors: list[dict] = []
    for nid, res in results:
        if isinstance(res, Exception):
            errors.append({"node": nid, "error": str(res)})
        else:
            acks[nid] = res
    return acks, errors


async def _post_one(http: httpx.AsyncClient, node: dict, path: str, timeout_s: float, json_body: dict | None = None) -> tuple[str, dict | Exception]:
    url = (node.get("worker_url") or "").rstrip("/") + path
    try:
        r = await http.post(url, json=json_body, timeout=timeout_s)
        r.raise_for_status()
        return node["node_id"], (r.json() if r.content else {"ok": True})
    except Exception as exc:
        return node["node_id"], exc


async def _broadcast_to_pool(
    app: FastAPI,
    pool: dict,
    path: str,
    timeout_s: float,
    json_body: dict | None = None,
) -> tuple[dict, list[dict]]:
    http: httpx.AsyncClient = app.state.http
    node_ids: list[str] = pool.get("node_ids", [])
    nodes_docs = await db.nodes().find(
        {"owner_username": pool["owner_username"], "node_id": {"$in": node_ids}}
    ).to_list(length=10)
    results = await asyncio.gather(*[_post_one(http, n, path, timeout_s, json_body) for n in nodes_docs])
    return _split_results(results)


@app.post("/pools")
async def pools_create(body: PoolCreateRequest, user: dict = Depends(get_current_user)):
    now = _now()
    doc = {
        "name": body.name,
        "owner_username": user["username"],
        "node_ids": [],
        "model": None,
        "initialized": False,
        "loaded": False,
        "delegate_peer_id": None,
        "created_at": now,
        "updated_at": now,
    }
    try:
        await db.pools().insert_one(doc)
    except DuplicateKeyError:
        raise HTTPException(status.HTTP_409_CONFLICT, f"You already have a pool named {body.name!r}.")
    return pool_to_response(doc)


@app.get("/pools")
async def pools_list(user: dict = Depends(get_current_user)):
    docs = await db.pools().find({"owner_username": user["username"]}).to_list(length=1000)
    return [pool_to_response(d) for d in docs]


@app.get("/pools/{name}")
async def pools_get(name: str, user: dict = Depends(get_current_user)):
    return pool_to_response(await _owned_pool(name, user))


@app.delete("/pools/{name}")
async def pools_delete(name: str, user: dict = Depends(get_current_user)):
    pool = await _owned_pool(name, user)
    if pool.get("loaded"):
        acks, errors = await _broadcast_to_pool(app, pool, "/unload", WORKER_TIMEOUT_DEFAULT)
        if errors:
            return JSONResponse(
                status_code=502,
                content={
                    "error": "unload failed; pool not deleted (workers may be in inconsistent state)",
                    "details": errors,
                    "acks": acks,
                },
            )
    if pool.get("node_ids"):
        await db.nodes().update_many(
            {"owner_username": user["username"], "node_id": {"$in": pool["node_ids"]}},
            {"$set": {"pool_name": None}},
        )
    await db.pools().delete_one({"_id": pool["_id"]})
    return {"ok": True}


@app.post("/pools/{name}/nodes")
async def pools_add_nodes(
    name: str,
    body: PoolAddNodesRequest,
    user: dict = Depends(get_current_user),
):
    pool = await _owned_pool(name, user)
    if pool.get("loaded"):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "pool is loaded; unload before changing membership.",
        )

    current = list(pool.get("node_ids", []))
    incoming: list[str] = []
    for nid in body.node_ids:
        if nid in current or nid in incoming:
            continue
        incoming.append(nid)

    if len(current) + len(incoming) > 1:
        raise HTTPException(400, "Pool maps to a single worker node.")

    for nid in incoming:
        node = await db.nodes().find_one({"owner_username": user["username"], "node_id": nid})
        if node is None:
            raise HTTPException(404, f"node {nid!r} not found")
        if node.get("pool_name"):
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                f"node {nid!r} is already in pool {node['pool_name']!r}.",
            )
        if node.get("status") == "loaded":
            raise HTTPException(
                400, f"node {nid!r} is loaded; must be registered or configured."
            )

    if incoming:
        await db.nodes().update_many(
            {"owner_username": user["username"], "node_id": {"$in": incoming}},
            {"$set": {"pool_name": name}},
        )
        await db.pools().update_one(
            {"_id": pool["_id"]},
            {
                "$set": {
                    "node_ids": current + incoming,
                    "initialized": False,
                    "updated_at": _now(),
                }
            },
        )

    pool = await db.pools().find_one({"_id": pool["_id"]})
    return pool_to_response(pool)


@app.delete("/pools/{name}/nodes/{node_id}")
async def pools_remove_node(
    name: str,
    node_id: str,
    user: dict = Depends(get_current_user),
):
    pool = await _owned_pool(name, user)
    if node_id not in (pool.get("node_ids") or []):
        raise HTTPException(404, f"node {node_id!r} is not in pool {name!r}.")

    if pool.get("loaded"):
        acks, errors = await _broadcast_to_pool(app, pool, "/unload", WORKER_TIMEOUT_DEFAULT)
        await db.pools().update_one(
            {"_id": pool["_id"]},
            {"$set": {"loaded": False, "updated_at": _now()}},
        )
        if errors:
            return JSONResponse(
                status_code=502,
                content={"error": "auto-unload failed", "details": errors, "acks": acks},
            )

    new_ids = [nid for nid in pool["node_ids"] if nid != node_id]
    await db.pools().update_one(
        {"_id": pool["_id"]},
        {
            "$set": {
                "node_ids": new_ids,
                "initialized": False,
                "updated_at": _now(),
            }
        },
    )
    await db.nodes().update_one(
        {"owner_username": user["username"], "node_id": node_id},
        {"$set": {"pool_name": None}},
    )

    pool = await db.pools().find_one({"_id": pool["_id"]})
    return pool_to_response(pool)


@app.post("/pools/{name}/initialize")
async def pools_initialize(
    name: str,
    body: PoolInitializeRequest,
    user: dict = Depends(get_current_user),
):
    pool = await _owned_pool(name, user)
    if pool.get("loaded"):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "pool is loaded; unload before re-initializing.",
        )
    if body.model not in SUPPORTED_MODELS:
        raise HTTPException(400, f"Unknown model {body.model!r}.")
    node_ids = pool.get("node_ids") or []
    if len(node_ids) != 1:
        raise HTTPException(400, "Pool must have exactly 1 node to initialize.")

    nodes_docs = await db.nodes().find(
        {"owner_username": user["username"], "node_id": {"$in": node_ids}}
    ).to_list(length=1)
    by_id = {n["node_id"]: n for n in nodes_docs}
    ordered = [by_id[nid] for nid in node_ids if nid in by_id]
    if len(ordered) != 1:
        raise HTTPException(400, "Node is missing.")

    http: httpx.AsyncClient = app.state.http
    node = ordered[0]
    try:
        r = await http.get(node["worker_url"].rstrip("/") + "/info", timeout=WORKER_TIMEOUT_INFO)
        r.raise_for_status()
    except Exception as exc:
        raise HTTPException(502, f"node {node['node_id']!r} /info unreachable: {exc}")

    payload = {"model": body.model}
    if body.delegate_peer_id:
        payload["peer_id"] = body.delegate_peer_id
    nid, res = await _post_one(http, node, "/configure", WORKER_TIMEOUT_DEFAULT, payload)
    if isinstance(res, Exception):
        return JSONResponse(
            status_code=502,
            content={"error": "worker failed /configure", "node": nid, "detail": str(res)},
        )

    await db.pools().update_one(
        {"_id": pool["_id"]},
        {
            "$set": {
                "model": body.model,
                "delegate_peer_id": body.delegate_peer_id,
                "initialized": True,
                "updated_at": _now(),
            }
        },
    )
    pool = await db.pools().find_one({"_id": pool["_id"]})
    return pool_to_response(pool)


@app.post("/pools/{name}/load")
async def pools_load(name: str, user: dict = Depends(get_current_user)):
    pool = await _owned_pool(name, user)
    if not pool.get("initialized"):
        raise HTTPException(409, "pool is not initialized.")
    acks, errors = await _broadcast_to_pool(app, pool, "/load", WORKER_TIMEOUT_LOAD)
    if errors:
        return JSONResponse(
            status_code=502,
            content={"error": "one or more workers failed /load", "details": errors, "acks": acks},
        )
    await db.pools().update_one(
        {"_id": pool["_id"]},
        {"$set": {"loaded": True, "updated_at": _now()}},
    )
    pool = await db.pools().find_one({"_id": pool["_id"]})
    return {"ok": True, "pool": pool_to_response(pool), "acks": acks}


@app.post("/pools/{name}/unload")
async def pools_unload(name: str, user: dict = Depends(get_current_user)):
    pool = await _owned_pool(name, user)
    acks, errors = await _broadcast_to_pool(app, pool, "/unload", WORKER_TIMEOUT_DEFAULT)
    await db.pools().update_one(
        {"_id": pool["_id"]},
        {"$set": {"loaded": False, "updated_at": _now()}},
    )
    if errors:
        return JSONResponse(
            status_code=502,
            content={"error": "one or more workers failed /unload", "details": errors, "acks": acks},
        )
    pool = await db.pools().find_one({"_id": pool["_id"]})
    return {"ok": True, "pool": pool_to_response(pool), "acks": acks}


async def _load_pool_for_infer(name: str, user: dict) -> dict | None:
    """Owner-scoped lookup for the infer router.

    Synthesises a ``state`` field from the existing ``initialized`` /
    ``loaded`` booleans so the router's ``state in {"ready","loaded"}``
    check works against pool docs.
    """
    pool = await db.pools().find_one(
        {"owner_username": user["username"], "name": name},
    )
    if pool is None:
        return None
    if pool.get("loaded") and pool.get("initialized"):
        pool["state"] = "loaded"
    elif pool.get("initialized"):
        pool["state"] = "initialized"
    else:
        pool["state"] = "pending"
    if pool.get("model") and not pool.get("model_name"):
        pool["model_name"] = pool["model"]
    return pool


@app.get("/api/state")
async def api_state(user: dict = Depends(get_current_user)):
    """Dashboard state: existing nodes/pools plus mesh devices and audit events.

    ``devices`` and ``events`` are additive fields consumed by the Task 7
    dashboard; the original ``nodes``/``pools``/``models`` keys are unchanged.
    If the pools/nodes collections are unreachable we still return the audit
    events with empty device lists so the dashboard degrades gracefully.
    """
    try:
        nodes_docs = await db.nodes().find({"owner_username": user["username"]}).to_list(length=10_000)
        pools_docs = await db.pools().find({"owner_username": user["username"]}).to_list(length=1000)
    except Exception:
        logger.exception("api_state: failed to read pools/nodes")
        nodes_docs, pools_docs = [], []

    nodes = [node_to_response(d) for d in nodes_docs]
    pools = [pool_to_response(d) for d in pools_docs]
    return {
        "user": {"username": user["username"]},
        "nodes": nodes,
        "pools": pools,
        # Dashboard-facing aliases (Task 7). "devices" surfaces known
        # nodes/pools; "events" is the orchestrator audit ring.
        "devices": nodes + pools,
        "events": audit.events,
        "models": list(SUPPORTED_MODELS),
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("orchestrator.app:app", host="0.0.0.0", port=8000, reload=False)
