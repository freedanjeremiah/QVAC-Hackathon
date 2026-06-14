# ComputePool → QVAC Delegation Mesh — In-Place Transform Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development. Steps use checkbox (`- [ ]`) syntax. This plan TRANSFORMS the existing computepool codebase already copied into this repo — it does NOT greenfield. Read the existing files you touch.

**Goal:** Keep computepool's architecture (FastAPI orchestrator control plane + Next.js dashboard + worker + repo structure) and make it hackathon-compliant: all inference via `@qvac/sdk`, the worker reborn as a Node QVAC engine, layer-shard cluster replaced by P2P **delegation**, all blockchain removed, plus a mandatory audit log.

**Architecture:** Orchestrator (Python, unchanged contract) dispatches inference to a **Node worker** that runs whole-model inference through `@qvac/sdk`. A worker can serve locally or **delegate** a request to a peer worker on another device over QVAC P2P (`startQVACProvider` / delegate client) — replacing the banned layer-shard AXL transport. Dashboard reused, chain UI stripped.

**Tech Stack:** Python 3.11 / FastAPI (orchestrator, control-plane only — not inference), Node 20+ / TypeScript / `@qvac/sdk` (worker, all inference), Next.js (frontend), pytest + vitest, Apache-2.0.

**Why the worker must be Node:** QVAC SDK is JS-only (`@qvac/sdk`: Node/Bare/Expo/Bun). There is no Python QVAC SDK. The orchestrator stays Python because it does control-plane work (pools, nodes, auth, routing), not AI inference — which the rules permit.

---

## What gets deleted (disqualifying / dead weight)

```
contracts/  facilitator/  sponsors/  MAINNET_DEPLOYMENT.md
docker-compose.gpu*.yml  docker-compose.tailscale.yml
orchestrator/: x402.py economics.py onchain.py chain.py keeperhub.py
               webhooks.py webhook_verifier.py inft/ tee/ migrations/
               api/attestation.py api/faucet.py
worker/ (Python): app.py model.py pipeline.py framing.py axl_client.py
                  coalition_sign.py settings.py requirements.txt
frontend/: all wagmi/viem/ethers deps + wallet/chain components
```

## What stays and is rewired

```
orchestrator/app.py            strip chain wiring; single-device pools; mount audit
orchestrator/api/infer.py      drop x402/economics/INFT; keep dispatch; add audit hooks
orchestrator/api/openai_compat.py  drop INFT/signer gating; keep OpenAI surface
orchestrator/auth.py db.py models.py settings.py  keep (prune chain fields)
orchestrator/router.py (NEW)   pure local-vs-delegate decision
orchestrator/audit.py (NEW)    structured audit log (model load/unload, TTFT, tok/s)
worker/ (NEW Node)             @qvac/sdk engine + HTTP contract + P2P delegate
frontend/                      strip chain; render mesh + metrics + audit
```

---

### Task 0: Prove `@qvac/sdk` runs + scaffold the Node worker

**Files:** Create `worker/package.json`, `worker/tsconfig.json`, `worker/.gitignore`, `worker/src/models.ts`, `worker/scripts/smoke-llm.ts`. This is the GATE — if the SDK cannot run here, stop and report BLOCKED with the exact error before any later task.

- [ ] **Step 1: Remove old Python worker, init Node worker**

```bash
cd worker
rm -f app.py model.py pipeline.py framing.py axl_client.py coalition_sign.py settings.py requirements.txt __init__.py
npm init -y
npm install @qvac/sdk fastify
npm install -D typescript tsx vitest @types/node
```

- [ ] **Step 2: `worker/tsconfig.json`**

```json
{ "compilerOptions": { "target": "ES2022", "module": "ES2022", "moduleResolution": "bundler", "strict": true, "esModuleInterop": true, "skipLibCheck": true, "outDir": "dist" }, "include": ["src", "scripts", "tests"] }
```

- [ ] **Step 3: `worker/package.json` — set `"type":"module"` + scripts**

```json
{ "type": "module", "scripts": { "test": "vitest run", "smoke:llm": "tsx scripts/smoke-llm.ts", "start": "tsx src/server.ts" } }
```

- [ ] **Step 4: `worker/.gitignore`**

```
node_modules/
dist/
models/
logs/*.jsonl
!logs/sample-demo-run.jsonl
```

- [ ] **Step 5: Discover real SDK exports**

Run: `cd worker && node -e "import('@qvac/sdk').then(m=>console.log(Object.keys(m))).catch(e=>{console.error('IMPORT FAIL',e);process.exit(1)})"`
Record the printed export names. If import fails, report BLOCKED with the full error (native build / runtime mismatch) — this changes the whole approach.

- [ ] **Step 6: `worker/src/models.ts`** (use the REAL exported constants from Step 5)

```ts
import { LLAMA_3_2_1B_INST_Q4_0 } from "@qvac/sdk"; // replace if Step 5 shows a different name
export const SMALL_LLM = LLAMA_3_2_1B_INST_Q4_0;
export const BIG_LLM = LLAMA_3_2_1B_INST_Q4_0;       // swap to largest that fits <=32GB once confirmed
export const EMBED_MODEL = "REPLACE_WITH_REAL_EMBED_EXPORT";
export const VISION_MODEL = "REPLACE_WITH_REAL_VISION_EXPORT";
```

- [ ] **Step 7: `worker/scripts/smoke-llm.ts`**

```ts
import { loadModel, completion, unloadModel } from "@qvac/sdk";
import { SMALL_LLM } from "../src/models.js";
const modelId = await loadModel({ modelSrc: SMALL_LLM, modelType: "llm" });
const result = completion({ modelId, history: [{ role: "user", content: "Say hello in five words." }], stream: true });
let ttft = 0, n = 0; const t = Date.now();
for await (const tok of result.tokenStream) { if (!ttft) ttft = Date.now() - t; n++; process.stdout.write(tok); }
console.log(`\nTTFT_ms=${ttft} tokens=${n} toks_per_s=${(n/((Date.now()-t)/1000)).toFixed(2)}`);
await unloadModel({ modelId });
```

- [ ] **Step 8: Run the smoke**

Run: `cd worker && npm run smoke:llm`
Expected: a greeting streams token-by-token, then `TTFT_ms=... tokens=... toks_per_s=...`. If the API signature differs, correct against `node_modules/@qvac/sdk` typings and note the real shapes in a comment at the top of `smoke-llm.ts` — this is the canonical SDK reference for Tasks 2–6.

- [ ] **Step 9: Commit**

```bash
git add worker/ && git commit -m "feat(worker): replace torch worker with @qvac/sdk node scaffold + proven smoke"
```

---

### Task 1: Worker audit logger (TDD)

**Files:** Create `worker/src/audit.ts`, `worker/tests/audit.test.ts`. Mandatory artifact.

- [ ] **Step 1: Failing test `worker/tests/audit.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { AuditLogger } from "../src/audit.js";
describe("AuditLogger", () => {
  it("records load + inference with metrics", () => {
    const sink: string[] = [];
    const log = new AuditLogger("worker-a", (l) => sink.push(l), () => "2026-06-15T00:00:00.000Z");
    log.modelLoad("small-llm");
    log.inference({ target: "local", prompt: "hi", tokens: 12, ttftMs: 80, tokensPerSec: 30 });
    expect(log.events).toHaveLength(2);
    expect(log.events[0]).toMatchObject({ kind: "model_load", model: "small-llm" });
    expect(JSON.parse(sink[1])).toMatchObject({ kind: "inference", tokens: 12, ttftMs: 80, tokensPerSec: 30, ts: "2026-06-15T00:00:00.000Z" });
  });
});
```

- [ ] **Step 2: Run → FAIL** `cd worker && npx vitest run tests/audit.test.ts` (AuditLogger undefined)

- [ ] **Step 3: Implement `worker/src/audit.ts`**

```ts
export type Target = "local" | "delegate";
export interface AuditEvent { ts: string; kind: "model_load" | "model_unload" | "inference"; device: string; model?: string; target?: Target; prompt?: string; tokens?: number; ttftMs?: number; tokensPerSec?: number; }
export class AuditLogger {
  readonly events: AuditEvent[] = [];
  constructor(private device: string, private sink: (l: string) => void, private clock: () => string = () => new Date().toISOString()) {}
  private emit(e: AuditEvent) { this.events.push(e); this.sink(JSON.stringify(e)); }
  modelLoad(model: string) { this.emit({ ts: this.clock(), kind: "model_load", device: this.device, model }); }
  modelUnload(model: string) { this.emit({ ts: this.clock(), kind: "model_unload", device: this.device, model }); }
  inference(x: { target: Target; prompt: string; tokens: number; ttftMs: number; tokensPerSec: number; model?: string }) { this.emit({ ts: this.clock(), kind: "inference", device: this.device, ...x }); }
}
export function fileSink(path: string) { const fs = require("node:fs"); return (l: string) => fs.appendFileSync(path, l + "\n"); }
```

- [ ] **Step 4: Run → PASS.** `cd worker && npx vitest run tests/audit.test.ts`

- [ ] **Step 5: Commit** `git add worker/src/audit.ts worker/tests/audit.test.ts && git commit -m "feat(worker): audit logger (mandatory artifact) with tests"`

---

### Task 2: QVAC engines (LLM + RAG + vision)

**Files:** Create `worker/src/qvac-llm.ts`, `worker/src/qvac-rag.ts`, `worker/src/qvac-vision.ts`. Use the SDK shapes proven in Task 0 Step 8.

> **Real SDK API (proven in T0, commit 0cc79d5 — see `worker/scripts/smoke-llm.ts` comment block):** `loadModel(opts)` resolves to the modelId **string**. `completion(params)` returns a `CompletionRun` with `.events` (AsyncIterable; `tokenStream` is DEPRECATED — do not use) and `.final` (Promise<CompletionFinal>). Stream tokens by filtering `event.type === "contentDelta"` → `event.text`. Metrics come from `.final` stats: `generatedTokens`, `timeToFirstToken`, `tokensPerSecond`, `backendDevice`. The SDK spawns a **Bare runtime subprocess** with a 30s init timeout — load the model once and keep the engine alive; never load/unload per request.

- [ ] **Step 1: `worker/src/qvac-llm.ts`**

```ts
import { loadModel, completion, unloadModel } from "@qvac/sdk";
export interface CompletionMetrics { text: string; tokens: number; ttftMs: number; tokensPerSec: number; device: string; }
export class LlmEngine {
  private modelId: string | null = null;
  constructor(private modelSrc: unknown) {}
  async load() { this.modelId = await loadModel({ modelSrc: this.modelSrc as any, modelType: "llm" }); }
  async unload() { if (this.modelId) await unloadModel({ modelId: this.modelId }); this.modelId = null; }
  // Yields token text deltas; returns final metrics from the SDK's own stats.
  async *complete(history: { role: string; content: string }[]): AsyncGenerator<string, CompletionMetrics> {
    if (!this.modelId) throw new Error("model not loaded");
    const run = completion({ modelId: this.modelId, history, stream: true });
    let text = "";
    for await (const ev of run.events) {
      if (ev.type === "contentDelta") { text += ev.text; yield ev.text; }
    }
    const final = await run.final;
    const s: any = final.stats ?? final; // align field path to installed typings
    return {
      text,
      tokens: s.generatedTokens,
      ttftMs: s.timeToFirstToken,
      tokensPerSec: s.tokensPerSecond,
      device: s.backendDevice,
    };
  }
}
```

- [ ] **Step 2: `worker/src/qvac-rag.ts`**

```ts
import { loadModel, ragSaveEmbeddings, ragSearch, unloadModel } from "@qvac/sdk";
import { EMBED_MODEL } from "./models.js";
export class RagEngine {
  private modelId: string | null = null;
  async load(documents: string[]) { this.modelId = await loadModel({ modelSrc: EMBED_MODEL as any, modelType: "embeddings" }); await ragSaveEmbeddings({ modelId: this.modelId, documents, chunk: true }); }
  async search(query: string, topK = 3): Promise<string[]> { if (!this.modelId) throw new Error("rag not loaded"); const r = await ragSearch({ modelId: this.modelId, query, topK }); return (r as any[]).map((x) => (typeof x === "string" ? x : x.text ?? JSON.stringify(x))); }
  async unload() { if (this.modelId) await unloadModel({ modelId: this.modelId }); this.modelId = null; }
}
```

- [ ] **Step 3: `worker/src/qvac-vision.ts`**

```ts
import { loadModel, completion, unloadModel } from "@qvac/sdk";
import { VISION_MODEL } from "./models.js";
export class VisionEngine {
  private modelId: string | null = null;
  async load() { this.modelId = await loadModel({ modelSrc: VISION_MODEL as any, modelType: "llm" }); }
  async describe(prompt: string, imagePath: string): Promise<string> { if (!this.modelId) throw new Error("vision not loaded"); const run = completion({ modelId: this.modelId, history: [{ role: "user", content: prompt, images: [imagePath] } as any], stream: false }); const final = await run.final; return (final as any).text ?? (final as any).content ?? ""; }
  async unload() { if (this.modelId) await unloadModel({ modelId: this.modelId }); this.modelId = null; }
}
```

- [ ] **Step 4: Verify compile** `cd worker && npx tsc --noEmit` → no errors (align `images`/`ragSearch` shapes to real typings if needed).

- [ ] **Step 5: Commit** `git add worker/src/qvac-*.ts && git commit -m "feat(worker): QVAC LLM/RAG/vision engines"`

---

### Task 3: P2P delegation (replaces AXL)

**Files:** Create `worker/src/delegate.ts`. Provider side = `startQVACProvider`; consumer side = delegate client. Resolve exact API from Task 0 Step 8 reference + `node_modules/@qvac/sdk`.

- [ ] **Step 1: `worker/src/delegate.ts`**

```ts
import { startQVACProvider } from "@qvac/sdk";
const TOPIC = process.env.MESH_TOPIC ?? "computepool-mesh-demo";
// Provider: register this worker so peers can delegate to it.
export async function startProvider(onRequest: (history: {role:string;content:string}[]) => AsyncGenerator<string>) {
  // Wire startQVACProvider's request callback to onRequest and stream tokens back.
  // Exact hook name from node_modules/@qvac/sdk — document it here once resolved.
  return startQVACProvider({ topic: TOPIC, firewall: undefined });
}
// Consumer: delegate one request to a peer provider, yield tokens back.
export async function* delegate(history: {role:string;content:string}[]): AsyncGenerator<string> {
  // Use the SDK delegated-inference client (counterpart to startQVACProvider).
  // Document the resolved API here once wired.
  throw new Error("wire SDK delegate client");
}
```

- [ ] **Step 2: Resolve + wire** the real provider callback and consumer delegate call from the installed typings. If the SDK exposes only one of the two, document the gap and implement the available side; report DONE_WITH_CONCERNS noting what's stubbed.

- [ ] **Step 3: Verify compile** `cd worker && npx tsc --noEmit`

- [ ] **Step 4: Commit** `git add worker/src/delegate.ts && git commit -m "feat(worker): QVAC P2P delegation (replaces AXL transport)"`

---

### Task 4: Worker HTTP server (orchestrator contract + audit)

**Files:** Create `worker/src/server.ts`, `worker/src/router.ts`. The orchestrator already calls the worker; keep a compatible contract: `POST /configure {model}` and `POST /generate {prompt,max_tokens,temperature}` returning SSE events `{event:"token",delta}` … `{event:"done",tokens,tokens_in}`. Add local-vs-delegate routing + audit.

- [ ] **Step 1: `worker/src/router.ts`** (pure)

```ts
export type Target = "local" | "delegate";
export interface RouteInput { estTokens: number; modality: "text" | "image" | "rag"; ramGB: number; isProvider: boolean; }
export function route(i: RouteInput): { target: Target; reason: string } {
  if (i.isProvider) return { target: "local", reason: "provider node runs everything locally" };
  if (i.modality === "image") return { target: "delegate", reason: "vision model lives on the provider" };
  if (i.modality === "rag") return { target: "delegate", reason: "RAG corpus lives on the provider" };
  if (i.estTokens >= 1024) return { target: "delegate", reason: "large job exceeds local budget" };
  if (i.ramGB < 6) return { target: "delegate", reason: "device below local RAM threshold" };
  return { target: "local", reason: "small job fits locally" };
}
```

- [ ] **Step 2: `worker/tests/router.test.ts`** — cover local small, delegate image/rag/large, provider-always-local. Run → PASS.

- [ ] **Step 3: `worker/src/server.ts`** — Fastify; on `/configure` load the model via `LlmEngine` (audit `modelLoad`); on `/generate` route, run `LlmEngine.complete` locally or `delegate()`, stream SSE tokens in the orchestrator's `{event:"token",delta}` / `{event:"done",tokens}` shape, and `audit.inference(...)` on completion. Use `fileSink("logs/worker.jsonl")`.

- [ ] **Step 4: Smoke** `cd worker && npm start` then `curl -N localhost:7000/generate -H 'content-type: application/json' -d '{"prompt":"hi","max_tokens":16}'` → SSE token events then a done event; `logs/worker.jsonl` gains load + inference lines.

- [ ] **Step 5: Commit** `git add worker/src/server.ts worker/src/router.ts worker/tests/router.test.ts && git commit -m "feat(worker): HTTP server with routing + audit, orchestrator-compatible SSE"`

---

### Task 5: Strip chain from orchestrator, keep control plane

**Files:** Delete chain modules; modify `orchestrator/app.py`, `orchestrator/api/infer.py`, `orchestrator/api/openai_compat.py`, `orchestrator/settings.py`, `orchestrator/models.py`.

- [ ] **Step 1: Delete chain modules**

```bash
cd orchestrator
rm -f x402.py economics.py onchain.py chain.py keeperhub.py webhooks.py webhook_verifier.py api/attestation.py api/faucet.py
rm -rf inft tee migrations
```

- [ ] **Step 2: Gut `api/infer.py`** — remove all x402/economics imports and the payment prelude (402 handling, verify/settle, `economics.on_*`). Keep `POST /pools/{name}/infer` and `/infer/stream`: load pool → dispatch to worker via injected `run_inference`/`run_inference_stream` → return result/SSE. Delete `/infer/verify` (x402-only). Remove `_check_inft_authorization`.

- [ ] **Step 3: Gut `api/openai_compat.py`** — drop `inft_client`, `signer`, INFT auth checks, `_checksum`, and signature headers/events. Keep `/v1/models` (list loaded pools) and `/v1/chat/completions` (stream + non-stream) calling `run_inference`/`stream_inference`.

- [ ] **Step 4: Prune `settings.py` + `models.py`** — remove x402/superfluid/0g/keeperhub/inft settings and any `inft_token_id`/chain fields on pool models. Reframe pool: a pool = a model loaded on one or more of YOUR devices; remove entry/exit layer-shard fields.

- [ ] **Step 5: Fix `app.py`** — remove imports/wiring for deleted modules (chain, economics, inft_client, tee signer, keeperhub, webhooks, faucet, attestation). Mount `infer` and `openai_compat` routers with only `run_inference`/`run_inference_stream`/`load_pool`. Remove `MODEL_LAYERS` entry/exit split; a pool maps a model to a single worker (plus optional delegate peer).

- [ ] **Step 6: Run orchestrator tests, delete chain tests**

```bash
cd orchestrator && rm -f tests/test_x402.py tests/test_economics_*.py tests/test_inft_*.py tests/test_keeperhub.py tests/test_chain.py tests/test_tee_signer.py tests/test_webhooks_dispatch.py tests/test_migration_inft_backfill.py tests/test_attestation*.py tests/test_settings.py
python -m pytest -q
```
Expected: remaining tests pass (fix imports in `tests/conftest.py` that referenced deleted modules). Update `test_infer_route.py` / `test_openai_compat_*` to the de-chained signatures.

- [ ] **Step 7: Commit** `git add -A orchestrator && git commit -m "refactor(orchestrator): remove all blockchain, keep control plane"`

---

### Task 6: Orchestrator → Node worker dispatch + audit + routing

**Files:** Create `orchestrator/worker_client.py` (replaces the torch/AXL dispatch), `orchestrator/audit.py`; modify `orchestrator/app.py` to inject them.

- [ ] **Step 1: `orchestrator/worker_client.py`** — async `run_inference(pool, body)` and `run_inference_stream(pool, body, request_id)` that POST to the Node worker's `/generate` (URL from the pool's node record) and translate its SSE `{event:"token",delta}`/`{event:"done",tokens,tokens_in}` into the dict shapes `api/infer.py` expects. On a delegate decision, target the provider node's worker URL.

- [ ] **Step 2: `orchestrator/audit.py`** — append-only JSONL of orchestrator-side events (request received, route decision local/delegate, tokens, TTFT measured at first token, tok/s) to `logs/orchestrator.jsonl`; expose recent events for the dashboard.

- [ ] **Step 3: Wire in `app.py`** — build the infer/openai routers with `run_inference=worker_client.run_inference`, `run_inference_stream=worker_client.run_inference_stream`; record audit around dispatch.

- [ ] **Step 4: Test** — add `orchestrator/tests/test_worker_client.py` mocking the worker SSE; assert token/done translation + audit lines. Run `python -m pytest -q tests/test_worker_client.py` → PASS.

- [ ] **Step 5: Commit** `git add -A orchestrator && git commit -m "feat(orchestrator): node-worker dispatch + audit + routing"`

---

### Task 7: Strip chain from frontend, rewire to mesh + audit

**Files:** Modify `frontend/` — remove web3 deps + components; point dashboard at orchestrator state + audit.

- [ ] **Step 1: Remove web3 deps** `cd frontend && npm uninstall wagmi viem ethers && npm install`

- [ ] **Step 2: Delete/gut chain UI** — find and remove wallet connect, x402/superfluid/0g/inft/usdc components and `frontend/lib` web3 calls:
```bash
cd frontend && grep -rl -iE "wagmi|viem|ethers|superfluid|x402|wallet|inft|usdc|0g" app components lib
```
Delete or gut each so the app builds without web3.

- [ ] **Step 3: Rewire data** — replace chain/payment views with: device/mesh list, live routing-decision feed (`target` + `reason`), per-device TTFT/tok-s panel, scrolling audit log — sourced from the orchestrator state + audit endpoints.

- [ ] **Step 4: Build** `cd frontend && npm run build` → succeeds with no web3 import errors.

- [ ] **Step 5: Commit** `git add -A frontend && git commit -m "refactor(frontend): strip chain, render mesh + metrics + audit"`

---

### Task 8: RAG + vision delegated paths end-to-end

**Files:** Modify `worker/src/server.ts` to handle `modality: "rag"` (load corpus via `RagEngine`, prepend hits to history) and `modality: "image"` (via `VisionEngine`); add `worker/scripts/corpus.json`.

- [ ] **Step 1:** On `/generate` with `modality==="rag"`, run `RagEngine.search`, prepend results as context, then `LlmEngine.complete`; audit as the resolved target.
- [ ] **Step 2:** On `modality==="image"`, call `VisionEngine.describe`; audit.
- [ ] **Step 3: Verify compile + smoke** each path; `logs/worker.jsonl` shows the embeddings/vision model loads.
- [ ] **Step 4: Commit** `git add -A worker && git commit -m "feat(worker): RAG + vision delegated paths"`

---

### Task 9: Demo script + audit artifact

**Files:** Create `scripts/demo_run.py` (drives the orchestrator OpenAI API through 3 beats) + commit a sample `logs/sample-demo-run.jsonl`.

- [ ] **Step 1:** `scripts/demo_run.py` posts to `/v1/chat/completions`: (a) small prompt → local, (b) large prompt → delegate, (c) a RAG query → delegate.
- [ ] **Step 2: Run** with worker + orchestrator up; confirm `logs/orchestrator.jsonl` + `logs/worker.jsonl` show local + delegate inferences with TTFT/tok-s. Copy a clean run to `logs/sample-demo-run.jsonl`.
- [ ] **Step 3: Commit** `git add scripts/demo_run.py logs/sample-demo-run.jsonl && git commit -m "feat: demo run + sample audit artifact"`

---

### Task 10: License, README, reproducibility, cleanup, submission

**Files:** Create `LICENSE`; rewrite `README.md`; delete leftover chain docs/compose.

- [ ] **Step 1: Delete dead top-level chain assets**

```bash
rm -rf contracts facilitator sponsors
rm -f MAINNET_DEPLOYMENT.md docker-compose.gpu.yml docker-compose.gpu-extra.yml docker-compose.tailscale.yml
```
Then grep the repo for leftover chain references and remove: `grep -rl -iE "superfluid|x402|0g|inft|keeperhub|usdc" . --exclude-dir=.git --exclude-dir=node_modules`.

- [ ] **Step 2: Apache-2.0** `curl -s https://www.apache.org/licenses/LICENSE-2.0.txt -o LICENSE`

- [ ] **Step 3: Rewrite `README.md`** — QVAC P2P delegation mesh pitch; explicit "all inference via `@qvac/sdk`, no cloud AI APIs"; architecture diagram (orchestrator ↔ node worker(s) ↔ QVAC P2P delegate); **hardware specs (CPU/GPU/RAM/storage) for every device**; exact reproduction steps (install orchestrator + worker + frontend, run worker `npm start`, run orchestrator, open dashboard, `python scripts/demo_run.py`); audit log location + link to `logs/sample-demo-run.jsonl`; track = General Purpose; Apache-2.0; demo video link.

- [ ] **Step 4: Cold-start repro check** — follow the README on a clean checkout; fix any gap. Verify `grep` for chain terms returns nothing outside node_modules.

- [ ] **Step 5: Record + link demo video** — 3 beats (local → delegate → dashboard/audit); upload unlisted to YouTube; paste link in README.

- [ ] **Step 6: Commit + push** `git add -A && git commit -m "docs: README, Apache-2.0, reproducibility; remove dead chain assets" && git push -u origin feat/qvac-delegation-mesh`

- [ ] **Step 7: Submit on DoraHacks** — create project, add team, track General Purpose, answer mandatory questions (remote APIs: none; audit log: yes), attach repo + unlisted video, optional build-in-public hashtag. Before Jun 21 2026 23:59 UTC.

---

## Self-Review

**Spec coverage:** inference via `@qvac/sdk` (T0,2,4,8) ✓ · worker reborn Node, torch removed (T0) ✓ · P2P delegation replaces AXL cluster (T3,4) ✓ · router local-vs-delegate (T4) ✓ · audit log mandatory (T1,6,9) ✓ · RAG (T2,8) ✓ · multimodal (T2,8) ✓ · OpenAI surface kept, de-chained (T5) ✓ · orchestrator control plane kept, chain stripped (T5,6) ✓ · frontend reused, chain stripped (T7) ✓ · Apache-2.0 + README + hardware specs + repro (T10) ✓ · video + DoraHacks submit (T10) ✓ · delete contracts/facilitator/sponsors/chain modules (T5,T10) ✓.

**Placeholder scan:** SDK P2P hook names (T3) and exact model export constants (T0) are deferred to the installed typings because the public docs don't publish them; each step names the file to read and what to wire — a real external-API resolution step, not a hand-wave. Pure logic (audit, router) is fully specified with tests.

**Type/contract consistency:** worker SSE shape `{event:"token",delta}` / `{event:"done",tokens,tokens_in}` matches what `orchestrator/api/infer.py` already parses (`stream_pool_inference`). `route()` signature consistent (T4). `AuditLogger.inference({target,prompt,tokens,ttftMs,tokensPerSec})` consistent across worker + orchestrator audit. Model constants centralized in `worker/src/models.ts`.

## Known external-API risks (resolve during execution)

- `@qvac/sdk` must install + run in this environment (T0 is the hard gate; BLOCK if not).
- Provider/consumer P2P hook names, multimodal `images` field, `ragSearch` return shape — confirm against installed typings.
- Exact model export constant names — confirm in T0 Step 5.
