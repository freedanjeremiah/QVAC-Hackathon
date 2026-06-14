# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A **QVAC edge-AI P2P delegation mesh** for the QVAC Hackathon (track: General
Purpose devices). Many devices, one private AI. There is **no blockchain** and
**no cloud AI API** — all inference, RAG, and multimodal vision run locally
through the QVAC SDK (`@qvac/sdk`), and any device can delegate a job to a peer
over QVAC's P2P delegated inference with automatic local fallback.

## Commands

### Worker (Node / TypeScript — the only component that runs inference)

```sh
cd worker
npm install
NODE_KIND=provider npm start     # serves its model to peers over QVAC P2P
NODE_KIND=consumer npm start     # delegates to a provider, falls back to local
npx tsc --noEmit                 # typecheck
npx vitest run                   # tests
```

First run downloads a small model to `~/.qvac/models`. The worker listens on
`:7000` with `POST /generate` (SSE) and `GET /info`.

### Orchestrator (Python / FastAPI — control plane, no inference)

```sh
python -m venv .venv && source .venv/Scripts/activate
pip install -r orchestrator/requirements.txt
uvicorn orchestrator.app:app --port 8000
python -m pytest -q orchestrator/tests
```

Requires MongoDB (`MONGODB_URI`). Local Mongo: `docker run -p 27017:27017 mongo`.

### Frontend (Next.js dashboard)

```sh
cd frontend
npm install
npm run dev      # http://localhost:3000
npm run build    # production build
```

### Demo

```sh
python scripts/demo_run.py       # with a worker running; streams 3 SSE beats
```

## Architecture

```
Next.js dashboard (frontend/) ──HTTP──▶ FastAPI orchestrator :8000 (control plane, no inference)
                                                │ HTTP /generate (SSE)
                                                ▼
   consumer worker :7000  ◀── QVAC P2P delegated inference ──▶  provider worker :7000
   (router: local vs delegate, fallbackToLocal)                 (startQVACProvider serves model)
              │                                                            │
              └───────────── worker/logs/worker.jsonl (audit) ────────────┘
```

### Worker internals (`worker/src/`)

- `server.ts` — Fastify app. Exposes `POST /generate` (SSE) and `GET /info`.
  Picks `BIG_LLM` for `provider`, `SMALL_LLM` for `consumer`. Writes the audit
  log to `logs/worker.jsonl`.
- `router.ts` — decides `local` vs `delegate` per request by job size, modality,
  and device RAM (`RAM_GB`).
- `qvac-llm.ts` / `qvac-rag.ts` / `qvac-vision.ts` — the three QVAC engines:
  local LLM completion, RAG retrieval, and multimodal vision. All inference goes
  through `@qvac/sdk`.
- `delegate.ts` — wraps QVAC's P2P delegated inference. Provider runs
  `startQVACProvider`; consumer calls `loadModel({ delegate: { providerPublicKey } })`
  then `completion`, with `fallbackToLocal`. Key-addressed over hyperswarm/hyperdht
  (no topic/pubsub).
- `audit.ts` — structured JSON-Lines audit logger (`model_load` and `inference`
  records with prompt/tokens/ttftMs/tokensPerSec).

### Orchestrator internals (`orchestrator/`)

- `app.py` — FastAPI control plane. Pools/nodes registry, auth, dispatch to the
  worker, a `healthcheck_loop` that polls each worker's `/info` every 10s, an
  audit ring (`logs/orchestrator.jsonl`), and `/api/state` for the dashboard. It
  does **no** inference — it dispatches to the worker over HTTP.
- `api/openai_compat.py` — OpenAI-compatible shim: `/v1/chat/completions`
  (streaming) and `/v1/models`, resolving a pool by name then dispatching to the
  same worker pipeline.
- `api/infer.py` — native pool inference routes.
- `worker_client.py` — HTTP client that calls the worker's `/generate`.
- `db.py` — Motor (async MongoDB): `users`, `nodes`, `pools` collections.
- A **pool** maps a model to a single worker node, optionally with a
  `delegate_peer_id` peer it may delegate to over the mesh. State:
  `registered → configured → loaded`; only `loaded` pools serve inference.

### Frontend (`frontend/`)

Next.js with React and Tailwind. **This is not the Next.js you know from
training data** — read `node_modules/next/dist/docs/` before writing
Next.js-specific code (see `frontend/AGENTS.md`). The dashboard shows the device
mesh, live routing decisions, per-device TTFT/tokens-per-sec, and the audit log.
State comes from the orchestrator's `/api/state`.

## Git conventions

- Do not commit files under `docs/superpowers/` or any `PRD-*.md` / `*.plan.md` /
  `*.spec.md` files — they are gitignored by design.
- `.venv/`, `node_modules/`, and runtime logs are gitignored. The committed audit
  sample is `worker/logs/sample-demo-run.jsonl`.

## Constraints

- All inference MUST go through `@qvac/sdk`. No cloud AI APIs. No blockchain.
- Worker callbacks (`/generate`, `/info`) are unauthenticated; never expose
  worker ports publicly.
- The orchestrator requires MongoDB to start.
