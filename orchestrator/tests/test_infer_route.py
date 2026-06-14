import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from unittest.mock import AsyncMock, patch


def _build_app(run_inference, run_inference_stream=None):
    from orchestrator.api.infer import build_router
    from orchestrator.auth import get_current_user

    app = FastAPI()
    app.include_router(build_router(
        run_inference=run_inference,
        run_inference_stream=run_inference_stream,
    ))
    app.dependency_overrides[get_current_user] = lambda: {"username": "test"}
    return app


def test_infer_409_when_pool_not_ready(_orchestrator_env):
    run_inference = AsyncMock(return_value={"text": "x"})
    app = _build_app(run_inference)
    client = TestClient(app)

    with patch("orchestrator.api.infer._load_pool", AsyncMock(return_value=None)):
        r = client.post("/pools/demo/infer", json={"prompt": "hi", "max_tokens": 10})
        assert r.status_code == 409
    run_inference.assert_not_awaited()


def test_infer_dispatches_to_run_inference(_orchestrator_env):
    run_inference = AsyncMock(return_value={"text": "hello", "tokens": 2, "pool": "demo"})
    app = _build_app(run_inference)
    client = TestClient(app)

    pool_doc = {"_id": "p1", "name": "demo", "model_name": "m", "state": "loaded"}
    with patch("orchestrator.api.infer._load_pool", AsyncMock(return_value=pool_doc)):
        r = client.post("/pools/demo/infer", json={"prompt": "hi", "max_tokens": 10})
        assert r.status_code == 200
        assert r.json()["text"] == "hello"
    run_inference.assert_awaited_once()


def test_infer_stream_501_when_not_configured(_orchestrator_env):
    run_inference = AsyncMock()
    app = _build_app(run_inference, run_inference_stream=None)
    client = TestClient(app)

    r = client.post("/pools/demo/infer/stream", json={"prompt": "hi", "max_tokens": 4})
    assert r.status_code == 501


def test_infer_stream_emits_sse_tokens_then_done(_orchestrator_env):
    async def fake_stream(pool, body, request_id):
        for i in range(2):
            yield {"event": "token", "delta": f"t{i}"}
        yield {"event": "done", "tokens_out": 2, "tokens_in": 1}

    run_inference = AsyncMock()
    app = _build_app(run_inference, run_inference_stream=fake_stream)
    client = TestClient(app)

    pool_doc = {"_id": "p1", "name": "demo", "model_name": "m", "state": "loaded"}
    with patch("orchestrator.api.infer._load_pool", AsyncMock(return_value=pool_doc)):
        r = client.post("/pools/demo/infer/stream", json={"prompt": "hi", "max_tokens": 4})
        assert r.status_code == 200
        text = r.text
        assert '"event": "token"' in text
        assert '"delta": "t0"' in text
        assert '"event": "done"' in text
