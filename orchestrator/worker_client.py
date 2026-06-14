"""Async client that dispatches inference to the Node QVAC worker.

The worker exposes ``POST /generate`` returning ``text/event-stream`` with
``data: {...}`` lines whose JSON payloads carry an ``event`` field:

  - ``{"event":"meta","tokens_in":<int>}``
  - ``{"event":"token","delta":"<text>"}`` (repeated)
  - ``{"event":"done","tokens":<int>,"tokens_in":<int>,"text":"<full>"}``
  - ``{"event":"error","error":"<msg>"}``

This module translates that stream into the dict shapes the infer helpers in
``orchestrator/api/infer.py`` expect (see ``stream_pool_inference``):

  - ``{"event":"meta","tokens_in":int}``
  - ``{"event":"token","delta":str}``
  - ``{"event":"done","tokens_in":int,"tokens_out":int,"text":str}``

The worker's ``done.tokens`` is mapped to ``tokens_out``.
"""
from __future__ import annotations

import json
import logging
import os
from typing import Any, AsyncIterator, Optional

import httpx


logger = logging.getLogger("discom.worker_client")

# Default worker endpoint when a pool/node does not carry a usable URL.
DEFAULT_WORKER_URL = os.environ.get("WORKER_URL", "http://localhost:7000")

# How long to keep the streaming connection open. Generation can be slow on
# CPU-only model loads, so this is generous.
WORKER_STREAM_TIMEOUT = float(os.environ.get("WORKER_STREAM_TIMEOUT", "600"))


def _resolve_worker_url(pool: dict | None, worker_url: Optional[str]) -> str:
    """Resolve the worker base URL for a pool.

    Resolution order:
      1. Explicit ``worker_url`` override (tests / callers that already know it).
      2. The pool's own ``worker_url`` if present.
      3. The first attached node record's ``worker_url`` — pools carry
         ``node_ids`` and (when the orchestrator attaches them) ``nodes``
         documents; a node doc holds ``worker_url`` (see ``models.Node``).
      4. The ``WORKER_URL`` env var (default ``http://localhost:7000``).

    NOTE: pool documents themselves store ``node_ids`` (not URLs). The
    orchestrator resolves node docs from Mongo before dispatch; when it does, it
    passes either an explicit ``worker_url`` or a pool dict that has had a
    ``worker_url`` / ``nodes`` field attached. If neither is available we fall
    back to the env var so local single-worker runs Just Work.
    """
    if worker_url:
        return worker_url.rstrip("/")

    if pool:
        direct = pool.get("worker_url")
        if direct:
            return str(direct).rstrip("/")

        # A node record (or list of them) may be attached to the pool dict.
        node = pool.get("node")
        if isinstance(node, dict) and node.get("worker_url"):
            return str(node["worker_url"]).rstrip("/")

        nodes = pool.get("nodes")
        if isinstance(nodes, list):
            for n in nodes:
                if isinstance(n, dict) and n.get("worker_url"):
                    return str(n["worker_url"]).rstrip("/")

    return DEFAULT_WORKER_URL.rstrip("/")


def _build_worker_body(body: dict) -> dict:
    """Pick the fields the worker's /generate endpoint accepts."""
    out: dict[str, Any] = {
        "prompt": body.get("prompt", ""),
        "max_tokens": int(body.get("max_tokens", 64)),
        "temperature": float(body.get("temperature", 0.7)),
    }
    modality = body.get("modality")
    if modality:
        out["modality"] = modality
    image_path = body.get("image_path")
    if image_path:
        out["image_path"] = image_path
    return out


def _parse_sse_line(line: str) -> Optional[dict]:
    """Parse one SSE line into a JSON payload, or None to skip it.

    Handles the ``data: `` prefix, blank lines and the ``[DONE]`` sentinel.
    """
    line = line.strip()
    if not line:
        return None
    if line.startswith("data:"):
        line = line[len("data:"):].strip()
    if not line or line == "[DONE]":
        return None
    try:
        return json.loads(line)
    except json.JSONDecodeError:
        logger.warning("worker emitted non-JSON SSE payload: %r", line)
        return None


def _translate_event(payload: dict) -> Optional[dict]:
    """Translate a worker SSE payload into the infer-helper dict shape.

    Raises ``RuntimeError`` on an ``error`` event.
    """
    event = payload.get("event")
    if event == "meta":
        return {"event": "meta", "tokens_in": int(payload.get("tokens_in", 0))}
    if event == "token":
        return {"event": "token", "delta": payload.get("delta", "")}
    if event == "done":
        # Worker's `tokens` is the generated count -> tokens_out.
        tokens_out = payload.get("tokens_out", payload.get("tokens", 0))
        return {
            "event": "done",
            "tokens_in": int(payload.get("tokens_in", 0)),
            "tokens_out": int(tokens_out or 0),
            "text": payload.get("text", ""),
        }
    if event == "error":
        raise RuntimeError(payload.get("error", "worker error"))
    # Unknown event: ignore.
    return None


async def run_inference_stream(
    *,
    pool: dict,
    body: dict,
    request_id: str,
    http: httpx.AsyncClient | None = None,
    worker_url: str | None = None,
) -> AsyncIterator[dict]:
    """POST to ``{worker_url}/generate`` and yield translated event dicts.

    Yields ``meta`` / ``token`` / ``done`` dicts as documented in the module
    docstring. ``http`` and ``worker_url`` may be injected so tests can drive
    this without a live worker.
    """
    url = _resolve_worker_url(pool, worker_url) + "/generate"
    worker_body = _build_worker_body(body)
    logger.info("dispatch req=%s -> %s (max_tokens=%s)", request_id, url, worker_body["max_tokens"])

    owns_client = http is None
    client = http or httpx.AsyncClient(timeout=WORKER_STREAM_TIMEOUT)
    try:
        async with client.stream("POST", url, json=worker_body) as resp:
            resp.raise_for_status()
            async for raw in resp.aiter_lines():
                payload = _parse_sse_line(raw)
                if payload is None:
                    continue
                translated = _translate_event(payload)
                if translated is not None:
                    yield translated
    finally:
        if owns_client:
            await client.aclose()


async def run_inference(
    *,
    pool: dict,
    body: dict,
    http: httpx.AsyncClient | None = None,
    worker_url: str | None = None,
) -> dict:
    """Drain ``run_inference_stream`` into a single result dict.

    Returns ``{"output": str, "tokens_in": int, "tokens_out": int, "hit_max": bool}``.
    """
    import uuid

    request_id = uuid.uuid4().hex
    max_tokens = int(body.get("max_tokens", 64))

    chunks: list[str] = []
    tokens_in = 0
    tokens_out = 0
    final_text: str | None = None

    async for ev in run_inference_stream(
        pool=pool,
        body=body,
        request_id=request_id,
        http=http,
        worker_url=worker_url,
    ):
        event = ev.get("event")
        if event == "token":
            chunks.append(ev.get("delta", ""))
        elif event == "meta":
            tokens_in = ev.get("tokens_in", tokens_in)
        elif event == "done":
            tokens_in = ev.get("tokens_in", tokens_in)
            tokens_out = ev.get("tokens_out", tokens_out)
            final_text = ev.get("text", final_text)

    # Prefer the worker's authoritative full text; fall back to concatenation.
    output = final_text if final_text else "".join(chunks)
    if not tokens_out:
        tokens_out = len(chunks)

    return {
        "output": output,
        "tokens_in": tokens_in,
        "tokens_out": tokens_out,
        "hit_max": tokens_out >= max_tokens,
    }
