#!/usr/bin/env python3
"""Demo driver for the QVAC Node worker.

Streams the worker's SSE /generate responses live for three demo "beats":
  1. A small text prompt (expected to route target=local).
  2. A larger text prompt (~200 words of generation).
  3. A RAG query that exercises the retrieval path (lazy-loads an embeddings
     model on the worker; may download on first use).

Each completed inference appends a structured audit record to the worker's
logs/worker.jsonl (model_load + per-inference prompt/tokens/ttftMs/tokensPerSec).
That file is the hackathon's audit artifact.

Usage:
    python scripts/demo_run.py

Config:
    WORKER_URL   base URL of the worker (default http://localhost:7000)

Uses only the Python standard library (urllib/json) to avoid env setup.
"""
import json
import os
import sys
import time
import urllib.error
import urllib.request

WORKER_URL = os.environ.get("WORKER_URL", "http://localhost:7000").rstrip("/")

# Each beat is a request body for POST /generate.
BEATS = [
    {
        "label": "Beat 1 - small text prompt",
        "body": {
            "prompt": "Name three benefits of on-device AI.",
            "max_tokens": 80,
            "temperature": 0.7,
            "modality": "text",
        },
    },
    {
        "label": "Beat 2 - larger text prompt (~200 words)",
        "body": {
            "prompt": (
                "Explain how P2P delegated inference improves privacy and "
                "latency, in about 200 words."
            ),
            "max_tokens": 320,
            "temperature": 0.7,
            "modality": "text",
        },
    },
    {
        "label": "Beat 3 - RAG query (lazy-loads embeddings model)",
        "body": {
            "prompt": "Why is on-device AI private?",
            "modality": "rag",
            "max_tokens": 80,
        },
    },
]


def run_beat(label: str, body: dict) -> bool:
    """Run a single beat. Returns True on a clean `done`, False on error.

    Streams the SSE response, printing token deltas live, and prints the
    assembled final text. An `error` event is printed and treated as a
    non-fatal failure so the caller can continue to the next beat.
    """
    print("\n" + "=" * 70)
    print(label)
    print("prompt:", body.get("prompt"))
    if body.get("modality") == "rag":
        print("modality: rag")
    print("=" * 70, flush=True)

    data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        f"{WORKER_URL}/generate",
        data=data,
        method="POST",
        headers={"content-type": "application/json", "accept": "text/event-stream"},
    )

    full_text = ""
    started = time.time()
    try:
        # Long timeout: beat 3 may trigger an embeddings-model download.
        with urllib.request.urlopen(req, timeout=900) as resp:
            for raw in resp:
                line = raw.decode("utf-8", errors="replace").strip()
                if not line or not line.startswith("data:"):
                    continue
                payload = line[len("data:"):].strip()
                if not payload:
                    continue
                try:
                    evt = json.loads(payload)
                except json.JSONDecodeError:
                    continue

                kind = evt.get("event")
                if kind == "token":
                    delta = evt.get("delta", "")
                    full_text += delta
                    sys.stdout.write(delta)
                    sys.stdout.flush()
                elif kind == "meta":
                    print(f"[meta] tokens_in={evt.get('tokens_in')}", flush=True)
                elif kind == "error":
                    print(f"\n[error] {evt.get('error')}", flush=True)
                    return False
                elif kind == "done":
                    elapsed = time.time() - started
                    final = evt.get("text") or full_text
                    print("\n" + "-" * 70)
                    print("final text:")
                    print(final.strip())
                    print(
                        f"[done] tokens={evt.get('tokens')} "
                        f"tokens_in={evt.get('tokens_in')} "
                        f"wall={elapsed:.1f}s",
                        flush=True,
                    )
                    return True
    except urllib.error.HTTPError as e:
        print(f"\n[error] HTTP {e.code}: {e.read().decode('utf-8', 'replace')}", flush=True)
        return False
    except Exception as e:  # noqa: BLE001 - keep the demo resilient per-beat
        print(f"\n[error] {type(e).__name__}: {e}", flush=True)
        return False

    # Stream ended without a `done` event.
    print("\n[warn] stream ended without a 'done' event", flush=True)
    return False


def main() -> int:
    print(f"QVAC demo runner -> {WORKER_URL}")
    results = []
    for beat in BEATS:
        ok = run_beat(beat["label"], beat["body"])
        results.append((beat["label"], ok))

    print("\n" + "=" * 70)
    print("SUMMARY")
    for label, ok in results:
        print(f"  {'OK ' if ok else 'ERR'}  {label}")
    print("=" * 70)

    # Exit 0 as long as at least one beat produced a clean completion; the
    # audit artifact only needs real inference records to be valid.
    return 0 if any(ok for _, ok in results) else 1


if __name__ == "__main__":
    sys.exit(main())
