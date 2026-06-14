import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from unittest.mock import MagicMock

from orchestrator.api.openai_compat import build_router


@pytest.fixture
def fake_pool():
    return {"name": "p1", "model": "Qwen/Qwen2.5-3B-Instruct", "loaded": True}


def _make_app(*, pools):
    """Build a tiny FastAPI app with build_router mounted and a mocked db."""
    app = FastAPI()
    fake_db = MagicMock()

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

    fake_db.pools.find = lambda *a, **kw: _Cursor(pools)
    app.include_router(build_router(db=fake_db))
    return app


@pytest.mark.asyncio
async def test_models_lists_loaded_pools(fake_pool, monkeypatch):
    monkeypatch.setenv("CP_OPENAI_AUTH_DEV_PASSTHROUGH", "1")
    app = _make_app(pools=[fake_pool])
    addr = "0x" + "ab" * 20
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        r = await c.get("/v1/models", headers={"Authorization": f"Bearer {addr}"})
    assert r.status_code == 200
    body = r.json()
    assert body["object"] == "list"
    ids = [m["id"] for m in body["data"]]
    assert "p1" in ids


@pytest.mark.asyncio
async def test_models_lists_all_loaded_pools(monkeypatch):
    monkeypatch.setenv("CP_OPENAI_AUTH_DEV_PASSTHROUGH", "1")
    pool_a = {"name": "p1", "model": "x", "loaded": True}
    pool_b = {"name": "p2", "model": "y", "loaded": True}
    app = _make_app(pools=[pool_a, pool_b])
    addr = "0x" + "ab" * 20
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        r = await c.get("/v1/models", headers={"Authorization": f"Bearer {addr}"})
    assert r.status_code == 200
    ids = [m["id"] for m in r.json()["data"]]
    assert set(ids) == {"p1", "p2"}


@pytest.mark.asyncio
async def test_models_rejects_missing_bearer():
    app = _make_app(pools=[])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://t") as c:
        r = await c.get("/v1/models")
    assert r.status_code in (401, 422)
