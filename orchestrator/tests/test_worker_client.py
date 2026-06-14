"""Tests for orchestrator.worker_client.

The worker is mocked by injecting a fake ``httpx.AsyncClient`` whose
``.stream(...)`` async context manager yields the worker's SSE ``data:`` lines
via ``aiter_lines()``. No live worker is required.
"""
import pytest

from orchestrator import worker_client


# Lines the Node worker emits on its text/event-stream response.
WORKER_SSE_LINES = [
    'data: {"event":"meta","tokens_in":3}',
    "",
    'data: {"event":"token","delta":"Hello"}',
    'data: {"event":"token","delta":" "}',
    'data: {"event":"token","delta":"world"}',
    "",
    'data: {"event":"done","tokens":3,"tokens_in":3,"text":"Hello world"}',
    "data: [DONE]",
]


class _FakeResponse:
    def __init__(self, lines, status_code=200):
        self._lines = lines
        self.status_code = status_code

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError(f"HTTP {self.status_code}")

    async def aiter_lines(self):
        for line in self._lines:
            yield line


class _FakeStreamCtx:
    def __init__(self, response):
        self._response = response

    async def __aenter__(self):
        return self._response

    async def __aexit__(self, *exc):
        return False


class FakeAsyncClient:
    """Minimal stand-in for httpx.AsyncClient supporting .stream()."""

    def __init__(self, lines, status_code=200):
        self._lines = lines
        self._status_code = status_code
        self.calls = []

    def stream(self, method, url, **kwargs):
        self.calls.append((method, url, kwargs))
        return _FakeStreamCtx(_FakeResponse(self._lines, self._status_code))


@pytest.mark.asyncio
async def test_run_inference_stream_translates_events():
    http = FakeAsyncClient(WORKER_SSE_LINES)
    events = []
    async for ev in worker_client.run_inference_stream(
        pool={},
        body={"prompt": "hi", "max_tokens": 16},
        request_id="req-1",
        http=http,
        worker_url="http://worker.test:7000",
    ):
        events.append(ev)

    assert events[0] == {"event": "meta", "tokens_in": 3}
    token_deltas = [e["delta"] for e in events if e["event"] == "token"]
    assert token_deltas == ["Hello", " ", "world"]
    done = events[-1]
    assert done["event"] == "done"
    # Worker's `tokens` mapped to tokens_out.
    assert done["tokens_out"] == 3
    assert done["tokens_in"] == 3
    assert done["text"] == "Hello world"

    # POSTed to the resolved /generate URL with the worker body.
    method, url, kwargs = http.calls[0]
    assert method == "POST"
    assert url == "http://worker.test:7000/generate"
    assert kwargs["json"]["prompt"] == "hi"
    assert kwargs["json"]["max_tokens"] == 16


@pytest.mark.asyncio
async def test_run_inference_drains_to_result_dict():
    http = FakeAsyncClient(WORKER_SSE_LINES)
    result = await worker_client.run_inference(
        pool={},
        body={"prompt": "hi", "max_tokens": 16},
        http=http,
        worker_url="http://worker.test:7000",
    )
    assert set(result) == {"output", "tokens_in", "tokens_out", "hit_max"}
    assert result["output"] == "Hello world"
    assert result["tokens_in"] == 3
    assert result["tokens_out"] == 3
    assert result["hit_max"] is False  # 3 < 16


@pytest.mark.asyncio
async def test_run_inference_hit_max_true_when_at_limit():
    http = FakeAsyncClient(WORKER_SSE_LINES)
    result = await worker_client.run_inference(
        pool={},
        body={"prompt": "hi", "max_tokens": 3},
        http=http,
        worker_url="http://worker.test:7000",
    )
    assert result["tokens_out"] == 3
    assert result["hit_max"] is True  # 3 >= 3


@pytest.mark.asyncio
async def test_error_event_raises_runtime_error():
    lines = [
        'data: {"event":"meta","tokens_in":1}',
        'data: {"event":"error","error":"model exploded"}',
    ]
    http = FakeAsyncClient(lines)
    with pytest.raises(RuntimeError, match="model exploded"):
        async for _ in worker_client.run_inference_stream(
            pool={},
            body={"prompt": "hi", "max_tokens": 4},
            request_id="req-err",
            http=http,
            worker_url="http://worker.test:7000",
        ):
            pass


def test_resolve_worker_url_precedence(monkeypatch):
    monkeypatch.setattr(worker_client, "DEFAULT_WORKER_URL", "http://env-default:7000")

    # explicit override wins
    assert worker_client._resolve_worker_url({"worker_url": "http://pool:1"}, "http://override:9") == "http://override:9"
    # pool.worker_url next
    assert worker_client._resolve_worker_url({"worker_url": "http://pool:1/"}, None) == "http://pool:1"
    # attached node record
    assert worker_client._resolve_worker_url({"node": {"worker_url": "http://node:2"}}, None) == "http://node:2"
    # attached nodes list
    assert worker_client._resolve_worker_url({"nodes": [{"worker_url": "http://n3:3"}]}, None) == "http://n3:3"
    # env fallback
    assert worker_client._resolve_worker_url({}, None) == "http://env-default:7000"
