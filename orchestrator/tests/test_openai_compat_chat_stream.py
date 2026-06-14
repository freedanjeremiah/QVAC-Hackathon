import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from unittest.mock import MagicMock

from orchestrator.api.openai_compat import build_router


class _Cursor:
    def __init__(self, items):
        self._items = list(items)
    def __aiter__(self):
        self._iter = iter(self._items)
        return self
    async def __anext__(self):
        try:
            return next(self._iter)
        except StopIteration:
            raise StopAsyncIteration


def _make_app(*, pool, stream_inference, run_inference=None):
    app = FastAPI()
    fake_db = MagicMock()
    fake_db.pools.find = lambda *a, **kw: _Cursor([pool] if pool else [])
    async def find_one(_):
        return pool
    fake_db.pools.find_one = find_one

    if run_inference is None:
        async def run_inference(**kw):
            raise RuntimeError("non-streaming path must not be hit in this test")

    app.include_router(build_router(
        db=fake_db, run_inference=run_inference, stream_inference=stream_inference,
    ))
    return app


@pytest.fixture
def pool():
    return {"name": "p1", "model": "m", "loaded": True}


@pytest.mark.asyncio
async def test_stream_emits_chunks_then_done(pool, monkeypatch):
    monkeypatch.setenv("CP_OPENAI_AUTH_DEV_PASSTHROUGH", "1")

    async def fake_stream(*, pool_name, prompt, max_tokens, temperature=0.7, **kw):
        for tok in ["hi", " back"]:
            yield {"token": tok}
        yield {"done": True, "tokens_in": 3, "tokens_out": 2}

    app = _make_app(pool=pool, stream_inference=fake_stream)
    addr = "0x" + "ab" * 20

    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        async with c.stream(
            "POST", "/v1/chat/completions",
            json={"model": "p1", "messages": [{"role": "user", "content": "hi"}], "stream": True},
            headers={"Authorization": f"Bearer {addr}"},
        ) as r:
            assert r.status_code == 200
            assert r.headers["content-type"].startswith("text/event-stream")
            raw_lines = []
            async for line in r.aiter_lines():
                raw_lines.append(line)

    text = "\n".join(raw_lines)
    assert '"content":"hi"' in text
    assert '"content":" back"' in text
    assert '"finish_reason":"stop"' in text
    assert "data: [DONE]" in text
    # No signature event in the de-chained shim.
    assert "event: signature" not in text


@pytest.mark.asyncio
async def test_stream_404_for_unknown_model(monkeypatch):
    monkeypatch.setenv("CP_OPENAI_AUTH_DEV_PASSTHROUGH", "1")

    async def fake_stream(**kw):
        if False: yield  # never produces
        return

    app = _make_app(pool=None, stream_inference=fake_stream)
    addr = "0x" + "ab" * 20
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        r = await c.post(
            "/v1/chat/completions",
            json={"model": "missing", "messages": [{"role": "user", "content": "hi"}], "stream": True},
            headers={"Authorization": f"Bearer {addr}"},
        )
    assert r.status_code == 404


@pytest.mark.asyncio
async def test_stream_503_when_stream_inference_not_configured(pool, monkeypatch):
    monkeypatch.setenv("CP_OPENAI_AUTH_DEV_PASSTHROUGH", "1")
    async def fake_run(**kw):
        return {"output": "x", "tokens_in": 1, "tokens_out": 1, "hit_max": False}
    app = _make_app(pool=pool, stream_inference=None, run_inference=fake_run)
    addr = "0x" + "ab" * 20
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        r = await c.post(
            "/v1/chat/completions",
            json={"model": "p1", "messages": [{"role": "user", "content": "hi"}], "stream": True},
            headers={"Authorization": f"Bearer {addr}"},
        )
    assert r.status_code == 503
