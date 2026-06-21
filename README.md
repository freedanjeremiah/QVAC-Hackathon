# QVAC Edge-AI P2P Delegation Mesh

> **Many devices, one private AI.** A peer-to-peer mesh where every device runs
> real LLM, RAG, and multimodal inference locally through the QVAC SDK — and
> delegates a job to a peer device when that is faster or cheaper, with automatic
> fallback to local.

**Hackathon:** [QVAC Hackathon: Unleash Edge AI](https://dorahacks.io/) (Tether)
**Track:** General Purpose devices

---

## Compliance statement

All AI inference, RAG, and multimodal vision run through the QVAC SDK
(`@qvac/sdk`). **No cloud AI APIs. No blockchain.** Licensed Apache-2.0.

---

## Architecture

Three components. The orchestrator is a pure control plane and does **no**
inference; all inference happens on the Node workers through QVAC.

```
            ┌──────────────────────────────────────────────┐
            │   Next.js dashboard (frontend/)               │
            │   device mesh · live routing · TTFT/tok-s ·   │
            │   audit log                                   │
            └───────────────┬──────────────────────────────┘
                            │ HTTP /api/state, /v1/...
                            ▼
            ┌──────────────────────────────────────────────┐
            │   FastAPI orchestrator (orchestrator/)        │
            │   control plane: pools/nodes · auth ·         │
            │   OpenAI-compatible API · dispatch · audit    │
            │   (NO inference)                              │
            └───────────────┬──────────────────────────────┘
                            │ HTTP /generate (SSE)
                            ▼
   ┌─────────────────────────────┐      QVAC P2P       ┌─────────────────────────────┐
   │  CONSUMER worker (worker/)  │  delegated inference │  PROVIDER worker (worker/)  │
   │  router: local vs delegate  │ ◀─────────────────▶ │  startQVACProvider serves   │
   │  @qvac/sdk completion/RAG/  │  loadModel({delegate})│ its model to peers          │
   │  vision · fallbackToLocal   │   + completion       │  @qvac/sdk inference        │
   └─────────────────────────────┘                      └─────────────────────────────┘
              │  writes                                            │  writes
              ▼                                                    ▼
        worker/logs/worker.jsonl  (structured audit: model loads + per-inference metrics)
```

| Component | Path | Stack | Responsibility |
|---|---|---|---|
| **Worker** | `worker/` | Node + TypeScript, `@qvac/sdk`, Fastify | Runs ALL inference (LLM completion, RAG, multimodal vision) locally via QVAC, or delegates to a peer over QVAC P2P with `fallbackToLocal`. Exposes `/generate` (SSE) and `/info`; writes the audit log. A `router` decides local vs delegate by job size, modality, and device RAM. |
| **Orchestrator** | `orchestrator/` | Python, FastAPI, MongoDB | Control plane only: pools/nodes registry, auth, OpenAI-compatible API (`/v1/chat/completions`, `/v1/models`), dispatch to the worker, an audit log, and `/api/state` for the dashboard. Does **no** inference. |
| **Frontend** | `frontend/` | Next.js, React, Tailwind | Dashboard: device mesh, live routing decisions, per-device TTFT and tokens/sec, and the audit log. |

---

## Hardware specs

The hackathon rules require disclosing the device(s) the demo runs on.

Track: **General Purpose devices** (≤ 32 GB RAM). The main device, per the
track rule (the highest-capacity node in the mesh), is the Acer Predator.

| Device | Role | CPU | GPU | RAM | Storage | OS |
|---|---|---|---|---|---|---|
| **Acer Predator Helios Neo 16** | Provider (main) | Intel Core i9-14900HX (14th gen) | NVIDIA GeForce RTX 4070 Laptop · 8 GB | 16 GB | 1 TB NVMe SSD | Windows 11 |
| **Lenovo IdeaPad Gaming 3 15IHU6 (82K1)** | Provider / consumer | Intel Core i5-11320H · 4C/8T @ 3.2 GHz | NVIDIA GeForce RTX 3050 Laptop · 4 GB | 16 GB | 512 GB NVMe SSD (Toshiba KBG40ZNT512G) | Windows 11 (build 26200) |
| **Apple MacBook Air (M1)** | Consumer (edge peer) | Apple M1 · 8-core CPU | 7-core GPU (unified memory) | 8 GB | 256 GB SSD | macOS |
| Oracle Ampere A1 (ARM) | Dev / CI node — **cloud, not a demo device** | Ampere Altra · 4 vCPU | — (CPU inference) | 24 GB | — | Ubuntu Linux (ARM64) |

> **Disclosure / honesty note:** the Oracle Ampere A1 is a cloud ARM VM used
> only during development and CI. It is **not** part of the demo mesh and is
> **not** counted as demo hardware — the recorded demo runs entirely on the
> three consumer devices above, consistent with the no-cloud, on-device premise.

> **TODO (human, mandatory):** attach a **system-profiler / Task Manager
> screenshot** for each demo device (Acer, Lenovo, MacBook) — the rules
> require visual hardware proof.

Demo pairing: **Acer Predator (provider, serves the larger model)** ⇄
**MacBook Air M1 (consumer, 8 GB)** over QVAC P2P — an 8 GB edge device served
a bigger model by a peer, with no cloud. Proven on the provider's GPU at
**~120–200 tokens/sec** (see
[`worker/logs/sample-demo-run.jsonl`](worker/logs/sample-demo-run.jsonl)).

---

## Reproducibility / run steps

### 1. Worker (the only thing that runs inference)

```bash
cd worker
npm install
NODE_KIND=provider npm start
```

> First run downloads a small model to `~/.qvac/models` (can take a few minutes).
> Start a second worker with `NODE_KIND=consumer` on another device and point it
> at the provider's public key via `MESH_PROVIDER_KEY=...` to exercise the
> delegated path.

The worker listens on `:7000` and exposes `POST /generate` (SSE) and `GET /info`.

### 2. Orchestrator (control plane)

```bash
python -m venv .venv && source .venv/Scripts/activate   # Windows: .venv\Scripts\activate
pip install -r orchestrator/requirements.txt
uvicorn orchestrator.app:app --port 8000
```

> The orchestrator needs MongoDB. Set `MONGODB_URI` (and optionally
> `MONGODB_DB`) — see `orchestrator/settings.py` / `orchestrator/db.py`. Spin up
> a local Mongo with:
>
> ```bash
> docker run -p 27017:27017 mongo
> ```
>
> then `export MONGODB_URI=mongodb://localhost:27017`. (The orchestrator is a
> pure JSON control plane; the dashboard UI is the Next.js app below.)

### 3. Frontend dashboard

```bash
cd frontend
npm install
npm run dev      # http://localhost:3000
```

### 4. Demo

With a worker running:

```bash
python scripts/demo_run.py
```

It streams three SSE "beats" (small text prompt, larger generation, a RAG query)
and appends structured records to the worker's audit log. `WORKER_URL` overrides
the default `http://localhost:7000`.

---

## Audit log

Every worker writes a structured, append-only JSON-Lines audit log to
`worker/logs/worker.jsonl`. Two record kinds:

- `model_load` — `{ ts, kind, device, model }`
- `inference` — `{ ts, kind, device, target, prompt, tokens, ttftMs, tokensPerSec }`
  where `target` is `local` or `delegate`.

A committed real demo run lives at
[`worker/logs/sample-demo-run.jsonl`](worker/logs/sample-demo-run.jsonl). Sample
lines:

```jsonl
{"ts":"2026-06-14T20:30:37.655Z","kind":"model_load","device":"provider","model":"BIG_LLM"}
{"ts":"2026-06-14T20:30:53.934Z","kind":"inference","device":"provider","target":"local","prompt":"Name three benefits of on-device AI.","tokens":346,"ttftMs":190.067,"tokensPerSec":115.99038017355647}
{"ts":"2026-06-14T20:30:59.274Z","kind":"inference","device":"provider","target":"local","prompt":"Explain how P2P delegated inference improves privacy and latency, in about 200 words.","tokens":564,"ttftMs":40.181,"tokensPerSec":198.17238678611824}
```

---

## Demo video

<!-- TODO: add unlisted YouTube link -->

---

## Submission checklist (TODO for human)

- [ ] Record an unlisted YouTube video of the 3-beat demo (small prompt → larger
      generation → RAG query, showing live routing and the audit log).
- [ ] Fill in the **Hardware specs** table above with real device specs.
- [ ] Push the `feat/qvac-delegation-mesh` branch and open it as the repo's main.
- [ ] Submit on DoraHacks (track: **General Purpose devices**). Answers:
      remote AI APIs = **none**; audit log = **yes**
      (`worker/logs/worker.jsonl`).
- [ ] Submit before **Jun 21 2026 23:59 UTC**.
