import json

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


def _make_app(*, pools, run_inference):
    app = FastAPI()
    fake_db = MagicMock()
    fake_db.pools.find = lambda *a, **kw: _Cursor(pools)
    async def find_one(filt):
        for p in pools:
            ok = True
            for k, v in filt.items():
                if p.get(k) != v:
                    ok = False; break
            if ok:
                return p
        return None
    fake_db.pools.find_one = find_one
    app.include_router(build_router(db=fake_db, run_inference=run_inference))
    return app


@pytest.fixture
def loaded_pool():
    return {"name": "p1", "model": "Qwen/Qwen2.5-3B-Instruct", "loaded": True}


@pytest.mark.asyncio
async def test_chat_completions_returns_openai_shape(loaded_pool, monkeypatch):
    monkeypatch.setenv("CP_OPENAI_AUTH_DEV_PASSTHROUGH", "1")

    async def fake_run(*, pool_name, prompt, max_tokens, temperature=0.7, **kw):
        return {"output": "hi back", "tokens_in": 5, "tokens_out": 2, "hit_max": False}

    app = _make_app(pools=[loaded_pool], run_inference=fake_run)
    addr = "0x" + "ab" * 20
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        r = await c.post(
            "/v1/chat/completions",
            json={"model": "p1", "messages": [{"role": "user", "content": "hi"}], "stream": False},
            headers={"Authorization": f"Bearer {addr}"},
        )

    assert r.status_code == 200
    # No signing headers anymore.
    assert "X-Computepool-Signature" not in r.headers
    assert "X-Computepool-Signer" not in r.headers

    body = json.loads(r.content)
    assert body["choices"][0]["message"]["content"] == "hi back"
    assert body["usage"]["prompt_tokens"] == 5
    assert body["usage"]["completion_tokens"] == 2
    assert body["choices"][0]["finish_reason"] == "stop"


@pytest.mark.asyncio
async def test_chat_completions_404_for_unknown_model(monkeypatch):
    monkeypatch.setenv("CP_OPENAI_AUTH_DEV_PASSTHROUGH", "1")
    async def fake_run(*, pool_name, prompt, max_tokens, temperature=0.7, **kw):
        raise RuntimeError("should not be called")
    app = _make_app(pools=[], run_inference=fake_run)
    addr = "0x" + "ab" * 20
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        r = await c.post(
            "/v1/chat/completions",
            json={"model": "missing", "messages": [{"role": "user", "content": "hi"}]},
            headers={"Authorization": f"Bearer {addr}"},
        )
    assert r.status_code == 404


@pytest.mark.asyncio
async def test_chat_completions_503_when_run_inference_not_configured(loaded_pool, monkeypatch):
    monkeypatch.setenv("CP_OPENAI_AUTH_DEV_PASSTHROUGH", "1")
    app = _make_app(pools=[loaded_pool], run_inference=None)
    addr = "0x" + "ab" * 20
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        r = await c.post(
            "/v1/chat/completions",
            json={"model": "p1", "messages": [{"role": "user", "content": "hi"}]},
            headers={"Authorization": f"Bearer {addr}"},
        )
    assert r.status_code == 503
