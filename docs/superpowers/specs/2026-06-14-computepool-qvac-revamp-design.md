# ComputePool v2 — QVAC Edge-AI Delegation Mesh

**Date:** 2026-06-14
**Hackathon:** QVAC Hackathon I — Unleash Edge AI (Tether). Build period Jun 1–21 2026. Deadline **Jun 21 2026, 23:59 UTC**.
**Track:** General Purpose devices (single track; multi-track entry not allowed).
**Source project:** https://github.com/freedanjeremiah/computepool

## Problem this revamp solves

The existing computepool fails two **mandatory** hackathon rules and cannot be submitted as-is:

1. **Inference engine.** `worker/model.py` uses `torch` + HuggingFace `AutoModelForCausalLM`. Rule: *all* inference, embeddings, RAG, multimodal, TTS/STT must use the QVAC SDK (`@qvac/sdk`).
2. **Cluster ban.** The project shards one model layer-wise across worker nodes to act as a perf-cluster ("turn N small GPUs into one virtual one", single-worker mode unsupported). Rule: *"performing inference on a cluster (even if it's your own private cloud) is not allowed."*

Blockchain/payments (Solidity, Superfluid, x402, 0G, KeeperHub) are off-thesis for QVAC and are removed, but they are **not** the disqualifier — the inference layer is.

## Approach

Keep the project's distinctive idea — many devices behaving like one — but reframe it from a banned **perf-cluster** into an **allowed delegation mesh**. The rules explicitly welcome this: General Purpose focus area *"Real-time applications that combine local inference with P2P delegation"*; Tinkerer *"phone → SBC → desktop meshes"*. QVAC ships P2P delegated inference (`startQVACProvider`) over Pear/Holepunch.

A lightweight **consumer node** runs small/fast jobs locally. A **router** decides, per request, whether to answer locally or **delegate** heavy jobs (big-model completion, vision, large-document RAG) to a stronger **provider node** (the user's own laptop) over QVAC P2P. No central server does inference; no cluster shards a single forward pass. Each device runs whole jobs via `@qvac/sdk`.

## Architecture

```
[Consumer node]  phone (Expo) or light laptop
  @qvac/sdk: loadModel(small LLM) → local completion for small jobs
  Router: classify job (size / modality / device capability) → local or delegate
                                            │ delegate (Pear topic)
                                            ▼
[Provider node]  user's laptop (<=32 GB RAM = track "main device")
  @qvac/sdk: startQVACProvider({ topic })
  loadModel(big LLM, embeddings, vision) → completion / ragSearch / multimodal
            ◀── token stream back over P2P ──
[Dashboard]  Next.js (reused) → live mesh view, routing decisions, audit log
```

## Components

| Component | Origin | Responsibility |
|---|---|---|
| `node/` QVAC runtime (JS/TS) | NEW | Wrap `@qvac/sdk`: `loadModel`, streaming `completion`, `ragSaveEmbeddings`/`ragSearch`, multimodal image input, `startQVACProvider` (provider) / delegate client (consumer). |
| Router / policy | NEW (replaces orchestrator scheduler) | Per-request decision: local vs delegate, by job size, modality, and device class. Single clear interface: `route(request) -> {target, reason}`. |
| Audit logger | NEW (**mandatory artifact**) | Structured JSON per run capturing: model load/unload events, prompt, token count, **TTFT**, **tokens/sec**, target device. One demo run produces a complete log file. |
| OpenAI-compat shim | adapt concept from `orchestrator/api/openai_compat.py` | Expose `/v1/chat/completions` wrapping QVAC `completion` so the dashboard and external tools have a stable API. |
| Dashboard | REUSE `frontend/` (Next.js) | Rewire to the mesh: device list, live routing decision feed, per-device TTFT/tok-s, audit log stream. Strip all chain/wallet UI. |
| Delete | — | `contracts/`, `facilitator/`, `sponsors/`, `orchestrator/` chain modules (`x402.py`, `economics.py`, `keeperhub.py`, `inft/`, `tee/`), `worker/model.py`, `worker/axl_client.py`, `worker/framing.py`, `worker/pipeline.py`, `docker` AXL stage. |

## Data flow (single request)

1. Consumer node receives a prompt (text, optionally image or doc-query).
2. Router classifies → `local` or `delegate`.
3. **Local:** `completion()` on the consumer's small model; stream tokens to UI.
4. **Delegate:** open Pear topic to provider; provider runs `completion` / `ragSearch` / multimodal; tokens stream back P2P to consumer, then to UI.
5. Audit logger records load/unload, prompt, tokens, TTFT, tok/s, target for every request.

## Models (QVAC, GGUF via Pear/HTTP)

- Consumer small LLM (e.g. Llama-3.2-1B-Instruct Q4_0).
- Provider larger LLM (largest that fits <=32 GB).
- Embeddings model (e.g. GTE-large) for RAG on provider.
- Vision-capable model for the multimodal delegated path.
- Optional: a Psy model demo if time allows (does not change track).

## Demo (unlisted YouTube video)

1. Phone asks an easy question → answered **locally**, instant.
2. Phone asks a hard question / sends an image / queries a large doc set → router **delegates to laptop** over P2P → answer streams back.
3. Dashboard shows the routing decision, per-device TTFT/tok-s, and the audit log scrolling.

Maps to judging: Innovation (P2P delegation), Capabilities (tool calling / multi-step), Performance (delegation + live metrics), Complexity & UX, Model Usage & Coverage (LLM + embeddings + vision).

## Mandatory submission artifacts

- Public GitHub repo, **Apache 2.0**.
- README: clear setup, runnable out-of-the-box on declared hardware, reproducibility instructions, **hardware specs (CPU/GPU/RAM/storage) for every device used**.
- Disclosure of any non-AI remote service (target: none).
- Structured **audit log** from one demo run (model loads/unloads + per-call prompt/tokens/TTFT/tok-s).
- Unlisted YouTube demo video.
- DoraHacks submission, track = General Purpose; optional build-in-public hashtag.

## 7-day timeline (Jun 14 → Jun 21)

- **D1** Strip chain + torch from repo; scaffold `node/` on `@qvac/sdk`; prove `loadModel` + streaming `completion` on the laptop.
- **D2** P2P delegation working: provider `startQVACProvider` ↔ consumer delegate client; token stream returns.
- **D3** Router (local-vs-delegate) + audit logger (mandatory artifact) producing structured JSON.
- **D4** RAG (`ragSaveEmbeddings`/`ragSearch`) + multimodal image path on delegated route; tool calling if time.
- **D5** Rewire Next.js dashboard: mesh view, live routing feed, per-device metrics; remove wallet/chain UI.
- **D6** Reproducibility README + hardware specs + evidence bundle.
- **D7** Record demo video; submit on DoraHacks (General Purpose); build-in-public posts.

## Risks & decisions

- **Phone/Expo QVAC integration** is the riskiest piece. Fallback: consumer node = a second laptop or SBC. Still valid for General Purpose (main device = the <=32 GB laptop). Phone is a stretch goal, not a blocker.
- **Early-bird bonus (Jun 17)** is likely missed given scope; primary deadline (Jun 21) is the target.
- **No cloud AI APIs** anywhere. Any remote service must be non-AI and disclosed.
- Inference engine rebuild on a new JS SDK is real work, not a reskin — accepted.

## Out of scope (YAGNI)

Blockchain, payments, token economics, multi-party slashing, TEE attestation, layer-sharding a single model, batching/parallel requests, multi-track submission.
