import json
import logging
import uuid
from typing import Any, AsyncIterator, Awaitable, Callable, Dict

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import JSONResponse, StreamingResponse

from ..auth import get_current_user


logger = logging.getLogger("discom.infer")


async def _load_pool(name: str, user: dict) -> dict | None:
    """Default loader; production overrides via build_router(load_pool=...)."""
    raise NotImplementedError("inject load_pool via build_router(load_pool=...)")


async def _run_inference_stream(
    pool: dict, body: dict, request_id: str
) -> AsyncIterator[dict]:
    """Default stream runner; production overrides via build_router(run_inference_stream=...)."""
    raise NotImplementedError("inject run_inference_stream via build_router(run_inference_stream=...)")
    # make mypy/type checkers treat this as an async generator
    yield  # pragma: no cover


async def stream_pool_inference(
    *,
    pool_name: str,
    prompt: str,
    max_tokens: int,
    temperature: float = 0.7,
    _pool: dict | None = None,
    _run_stream: Callable[..., AsyncIterator[dict]] | None = None,
) -> AsyncIterator[dict]:
    """Core token-yielding async generator.

    Yields ``{"token": str}`` for each token and ends with
    ``{"done": True, "tokens_in": int, "tokens_out": int}``.

    The private ``_pool`` and ``_run_stream`` parameters are used by the
    route (which already has both objects) and by tests (which mock them).
    When called standalone without those arguments the module-level
    ``_load_pool`` / ``_run_inference_stream`` stubs are used — they raise
    ``NotImplementedError`` unless patched.
    """
    if _pool is None:
        # No user context available at this level; load_pool requires one.
        # Callers that need auth must pass _pool directly.
        _pool = await _load_pool(pool_name, {})

    run_stream = _run_stream if _run_stream is not None else _run_inference_stream

    body = {"prompt": prompt, "max_tokens": max_tokens, "temperature": temperature}
    request_id = str(uuid.uuid4())

    tokens_in = 0
    tokens_out = 0
    last_text: str | None = None

    async for ev in run_stream(pool=_pool, body=body, request_id=request_id):
        event_type = ev.get("event")
        if event_type == "token":
            # Worker emits the decoded text as `delta`; tolerate `token` for forward-compat.
            token_text = ev.get("delta") or ev.get("token") or ""
            tokens_out += 1
            yield {"token": token_text}
        elif event_type == "meta":
            tokens_in = ev.get("tokens_in", tokens_in)
        elif event_type == "done":
            # Worker emits the count as `tokens` on the done event; map both shapes.
            tokens_in = ev.get("tokens_in", tokens_in)
            tokens_out = ev.get("tokens_out", ev.get("tokens", tokens_out))
            last_text = ev.get("text", last_text)

    yield {
        "done": True,
        "tokens_in": tokens_in,
        "tokens_out": tokens_out,
        "text": last_text,
    }


async def run_pool_inference(
    *,
    pool_name: str,
    prompt: str,
    max_tokens: int,
    temperature: float = 0.7,
    _pool: dict | None = None,
    _run_stream: Callable[..., AsyncIterator[dict]] | None = None,
) -> dict:
    """Drain ``stream_pool_inference`` into a single result dict.

    Returns::

        {
            "output": "<concatenated tokens>",
            "tokens_in": int,
            "tokens_out": int,
            "hit_max": bool,
        }
    """
    tokens: list[str] = []
    tokens_in = 0
    tokens_out = 0

    async for ev in stream_pool_inference(
        pool_name=pool_name,
        prompt=prompt,
        max_tokens=max_tokens,
        temperature=temperature,
        _pool=_pool,
        _run_stream=_run_stream,
    ):
        if "token" in ev:
            tokens.append(ev["token"])
        elif ev.get("done"):
            tokens_in = ev["tokens_in"]
            tokens_out = ev["tokens_out"]

    return {
        "output": "".join(tokens),
        "tokens_in": tokens_in,
        "tokens_out": tokens_out,
        "hit_max": tokens_out >= max_tokens,
    }


def build_router(
    *,
    run_inference: Callable[..., Awaitable[dict]],
    run_inference_stream: Callable[..., AsyncIterator[Dict[str, Any]]] | None = None,
    load_pool: Callable[..., Awaitable[dict | None]] | None = None,
    http: httpx.AsyncClient | None = None,
) -> APIRouter:
    router = APIRouter()

    @router.post("/pools/{name}/infer")
    async def infer(
        name: str,
        request: Request,
        user: dict = Depends(get_current_user),
    ):
        body = await request.json()
        # Resolve at call time so tests can patch _load_pool via the module global.
        lp = load_pool if load_pool is not None else _load_pool
        pool = await lp(name, user)
        if pool is None or pool.get("state") not in ("ready", "loaded"):
            raise HTTPException(409, "pool not ready")

        result = await run_inference(pool=pool, body=body)
        return JSONResponse(status_code=200, content=result)

    @router.post("/pools/{name}/infer/stream")
    async def infer_stream(
        name: str,
        request: Request,
        user: dict = Depends(get_current_user),
    ):
        if run_inference_stream is None:
            raise HTTPException(501, "streaming not configured")

        body = await request.json()
        max_tokens = int(body.get("max_tokens", 64))
        lp = load_pool if load_pool is not None else _load_pool
        pool = await lp(name, user)
        if pool is None or pool.get("state") not in ("ready", "loaded"):
            raise HTTPException(409, "pool not ready")

        prompt = body.get("prompt", "")
        temperature = float(body.get("temperature", 0.7))
        request_id = str(uuid.uuid4())

        async def event_stream():
            tokens_emitted = 0
            try:
                async for ev in stream_pool_inference(
                    pool_name=name,
                    prompt=prompt,
                    max_tokens=max_tokens,
                    temperature=temperature,
                    _pool=pool,
                    _run_stream=run_inference_stream,
                ):
                    if "token" in ev:
                        # Translate the helper's `{"token": str}` shape into the wire
                        # format the frontend consumes:
                        # `{event:"token", delta:str, request_id:str}`.
                        tokens_emitted += 1
                        yield (
                            "data: "
                            + json.dumps({
                                "event": "token",
                                "request_id": request_id,
                                "seq": tokens_emitted - 1,
                                "delta": ev["token"],
                            })
                            + "\n\n"
                        )
                    elif ev.get("done"):
                        done_payload = {
                            "event": "done",
                            "request_id": request_id,
                            "tokens": ev.get("tokens_out", tokens_emitted),
                            "tokens_in": ev.get("tokens_in", 0),
                        }
                        if ev.get("text"):
                            done_payload["text"] = ev["text"]
                        yield "data: " + json.dumps(done_payload) + "\n\n"
                    else:
                        # Pass any other event types through unchanged.
                        yield f"data: {json.dumps(ev)}\n\n"
            except Exception as e:
                logger.exception("infer_stream upstream failed req=%s", request_id)
                yield f"data: {json.dumps({'event': 'error', 'request_id': request_id, 'error': repr(e)})}\n\n"

        return StreamingResponse(
            event_stream(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
            },
        )

    return router
