# ComputePool v2 — QVAC Delegation Mesh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild computepool as a hackathon-compliant QVAC edge-AI app: a P2P delegation mesh where a light consumer node runs small jobs locally and delegates heavy jobs to a stronger provider node, all inference via `@qvac/sdk`, with a mandatory audit log and a live dashboard.

**Architecture:** Two Node/TypeScript processes — a **consumer** (router + small local model + delegate client) and a **provider** (`startQVACProvider` + big model + RAG + vision) — talk over QVAC P2P (Pear topic). A reused Next.js dashboard shows the mesh, routing decisions, and per-device metrics. Pure-logic units (router, audit logger) are TDD'd with vitest; SDK-bound units are verified with smoke scripts against real hardware.

**Tech Stack:** Node.js 20+, TypeScript, `@qvac/sdk`, vitest, Fastify (OpenAI-compat HTTP shim), Next.js (reused frontend), Apache-2.0.

---

## File Structure

```
node/
  package.json                 deps: @qvac/sdk, fastify, vitest, typescript
  tsconfig.json
  src/
    models.ts                  model id constants + modelSrc map
    qvac-llm.ts                loadModel + streaming completion wrapper
    qvac-rag.ts                ragSaveEmbeddings / ragSearch wrapper
    qvac-vision.ts             multimodal image completion wrapper
    provider.ts                startQVACProvider + serve completion/rag/vision
    consumer.ts                router-driven entrypoint + delegate client
    router.ts                  pure: route(request) -> {target, reason}
    audit.ts                   pure: AuditLogger -> structured JSON lines
    server.ts                  Fastify /v1/chat/completions shim + /api/state
    types.ts                   shared types (Request, RouteDecision, AuditEvent)
  scripts/
    smoke-llm.ts               proves loadModel + completion on this device
    smoke-provider.ts          starts a provider for manual delegate test
    demo-run.ts                scripted 3-beat demo -> writes audit log
  tests/
    router.test.ts
    audit.test.ts
  logs/                        audit output (gitignored except sample)
frontend/                      reused from computepool, rewired
README.md                      reproducibility + hardware specs
LICENSE                        Apache-2.0
```

---

### Task 0: Toolchain + prove `@qvac/sdk` runs on this device

**Files:**
- Create: `node/package.json`, `node/tsconfig.json`, `node/src/models.ts`, `node/scripts/smoke-llm.ts`, `node/.gitignore`

This task is environment proof, not TDD: it confirms the SDK loads a model and streams tokens on the build machine before any logic is written.

- [ ] **Step 1: Init node project**

Run:
```bash
cd node
npm init -y
npm install @qvac/sdk fastify
npm install -D typescript tsx vitest @types/node
```

- [ ] **Step 2: Add `node/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ES2022",
    "moduleResolution": "bundler",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "outDir": "dist"
  },
  "include": ["src", "scripts", "tests"]
}
```

- [ ] **Step 3: Add `"type": "module"` and scripts to `node/package.json`**

Merge into package.json:
```json
{
  "type": "module",
  "scripts": {
    "test": "vitest run",
    "smoke:llm": "tsx scripts/smoke-llm.ts",
    "provider": "tsx src/provider.ts",
    "consumer": "tsx src/consumer.ts",
    "server": "tsx src/server.ts",
    "demo": "tsx scripts/demo-run.ts"
  }
}
```

- [ ] **Step 4: Add `node/.gitignore`**

```
node_modules/
dist/
logs/*.jsonl
!logs/sample-demo-run.jsonl
models/
```

- [ ] **Step 5: Define model sources in `node/src/models.ts`**

Use the exact constants the installed SDK exports. Discover them first:
```bash
node -e "import('@qvac/sdk').then(m => console.log(Object.keys(m)))"
```
Then write `models.ts` using the real exported constant names (the docs reference e.g. `LLAMA_3_2_1B_INST_Q4_0`, `GTE_LARGE_FP16`). Example shape:
```ts
import { LLAMA_3_2_1B_INST_Q4_0 } from "@qvac/sdk";

export const SMALL_LLM = LLAMA_3_2_1B_INST_Q4_0;        // consumer
export const BIG_LLM = LLAMA_3_2_1B_INST_Q4_0;          // provider: swap to largest that fits <=32GB
export const EMBED_MODEL = "GTE_LARGE_FP16";            // replace with real export
export const VISION_MODEL = "REPLACE_WITH_REAL_VISION_EXPORT";
```
If a referenced constant does not exist in the install, list available model constants from Step 5's `Object.keys` output and pick the closest, then record the choice in a code comment.

- [ ] **Step 6: Write smoke script `node/scripts/smoke-llm.ts`**

```ts
import { loadModel, completion, unloadModel } from "@qvac/sdk";
import { SMALL_LLM } from "../src/models.js";

const t0 = Date.now();
const modelId = await loadModel({ modelSrc: SMALL_LLM, modelType: "llm" });
console.log("loaded in ms:", Date.now() - t0);

const result = completion({
  modelId,
  history: [{ role: "user", content: "Say hello in five words." }],
  stream: true,
});

let first = 0, n = 0;
const start = Date.now();
for await (const token of result.tokenStream) {
  if (!first) first = Date.now() - start;
  n++;
  process.stdout.write(token);
}
console.log(`\nTTFT_ms=${first} tokens=${n} toks_per_s=${(n / ((Date.now() - start) / 1000)).toFixed(2)}`);
await unloadModel({ modelId });
```

- [ ] **Step 7: Run smoke and confirm tokens stream**

Run: `npm run smoke:llm`
Expected: a short greeting prints token-by-token, then a line like `TTFT_ms=... tokens=... toks_per_s=...`. If the API signature differs from the docs, fix `smoke-llm.ts` against the installed types (`node_modules/@qvac/sdk`) and note corrections in a comment — this is the canonical reference for all later SDK calls.

- [ ] **Step 8: Commit**

```bash
git add node/package.json node/tsconfig.json node/src/models.ts node/scripts/smoke-llm.ts node/.gitignore
git commit -m "chore: scaffold node + prove @qvac/sdk completion smoke"
```

---

### Task 1: Shared types

**Files:**
- Create: `node/src/types.ts`

- [ ] **Step 1: Define shared types**

```ts
export type Modality = "text" | "image" | "rag";

export interface InferRequest {
  prompt: string;
  modality: Modality;
  imagePath?: string;      // set when modality === "image"
  ragQuery?: string;       // set when modality === "rag"
  estTokens: number;       // caller's estimate of prompt size in tokens
}

export type Target = "local" | "delegate";

export interface RouteDecision {
  target: Target;
  reason: string;
}

export interface AuditEvent {
  ts: string;              // ISO timestamp
  kind: "model_load" | "model_unload" | "inference";
  device: string;         // node id, e.g. "consumer" | "provider"
  model?: string;
  target?: Target;
  prompt?: string;
  tokens?: number;
  ttftMs?: number;
  tokensPerSec?: number;
}
```

- [ ] **Step 2: Commit**

```bash
git add node/src/types.ts
git commit -m "feat: shared mesh types"
```

---

### Task 2: Router (pure logic, TDD)

**Files:**
- Create: `node/src/router.ts`
- Test: `node/tests/router.test.ts`

Routing policy: delegate when the job is heavy (image, RAG, or large text) OR the consumer device is below a capability threshold; otherwise run locally.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from "vitest";
import { route } from "../src/router.js";

const caps = { ramGB: 8, isProvider: false };

describe("route", () => {
  it("runs small text jobs locally", () => {
    const d = route({ prompt: "hi", modality: "text", estTokens: 20 }, caps);
    expect(d.target).toBe("local");
  });
  it("delegates image jobs", () => {
    const d = route({ prompt: "describe", modality: "image", imagePath: "x.png", estTokens: 30 }, caps);
    expect(d.target).toBe("delegate");
    expect(d.reason).toMatch(/multimodal/i);
  });
  it("delegates rag jobs", () => {
    const d = route({ prompt: "q", modality: "rag", ragQuery: "q", estTokens: 30 }, caps);
    expect(d.target).toBe("delegate");
  });
  it("delegates large text jobs", () => {
    const d = route({ prompt: "long", modality: "text", estTokens: 2000 }, caps);
    expect(d.target).toBe("delegate");
    expect(d.reason).toMatch(/large/i);
  });
  it("runs everything locally when this node is the provider", () => {
    const d = route({ prompt: "long", modality: "text", estTokens: 5000 }, { ramGB: 32, isProvider: true });
    expect(d.target).toBe("local");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd node && npx vitest run tests/router.test.ts`
Expected: FAIL — `route` is not defined.

- [ ] **Step 3: Implement `node/src/router.ts`**

```ts
import type { InferRequest, RouteDecision } from "./types.js";

export interface DeviceCaps {
  ramGB: number;
  isProvider: boolean;
}

const LARGE_TEXT_TOKENS = 1024;
const MIN_LOCAL_RAM_GB = 6;

export function route(req: InferRequest, caps: DeviceCaps): RouteDecision {
  if (caps.isProvider) return { target: "local", reason: "this node is the provider" };
  if (req.modality === "image") return { target: "delegate", reason: "multimodal job needs the vision model on the provider" };
  if (req.modality === "rag") return { target: "delegate", reason: "RAG corpus lives on the provider" };
  if (req.estTokens >= LARGE_TEXT_TOKENS) return { target: "delegate", reason: "large text job exceeds local budget" };
  if (caps.ramGB < MIN_LOCAL_RAM_GB) return { target: "delegate", reason: "device below local-inference RAM threshold" };
  return { target: "local", reason: "small text job fits on the local model" };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd node && npx vitest run tests/router.test.ts`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add node/src/router.ts node/tests/router.test.ts
git commit -m "feat: routing policy with tests"
```

---

### Task 3: Audit logger (pure logic, TDD)

**Files:**
- Create: `node/src/audit.ts`
- Test: `node/tests/audit.test.ts`

The audit log is a **mandatory submission artifact**: it must capture model loads/unloads and per-inference prompt, tokens, TTFT, tokens/sec. The logger writes one JSON object per line (JSONL) and exposes the in-memory events for the dashboard.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, it, expect } from "vitest";
import { AuditLogger } from "../src/audit.js";

describe("AuditLogger", () => {
  it("records load and inference events with metrics", () => {
    const sink: string[] = [];
    const log = new AuditLogger("consumer", (line) => sink.push(line), () => "2026-06-14T00:00:00.000Z");
    log.modelLoad("small-llm");
    log.inference({ target: "local", prompt: "hi", tokens: 12, ttftMs: 80, tokensPerSec: 30 });

    expect(log.events).toHaveLength(2);
    expect(log.events[0]).toMatchObject({ kind: "model_load", device: "consumer", model: "small-llm" });
    expect(log.events[1]).toMatchObject({ kind: "inference", tokens: 12, ttftMs: 80, tokensPerSec: 30 });
    expect(sink).toHaveLength(2);
    expect(JSON.parse(sink[1]).ts).toBe("2026-06-14T00:00:00.000Z");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd node && npx vitest run tests/audit.test.ts`
Expected: FAIL — `AuditLogger` not defined.

- [ ] **Step 3: Implement `node/src/audit.ts`**

```ts
import type { AuditEvent, Target } from "./types.js";

type Sink = (line: string) => void;
type Clock = () => string;

export class AuditLogger {
  readonly events: AuditEvent[] = [];
  constructor(
    private device: string,
    private sink: Sink,
    private clock: Clock = () => new Date().toISOString(),
  ) {}

  private emit(e: AuditEvent) {
    this.events.push(e);
    this.sink(JSON.stringify(e));
  }
  modelLoad(model: string) {
    this.emit({ ts: this.clock(), kind: "model_load", device: this.device, model });
  }
  modelUnload(model: string) {
    this.emit({ ts: this.clock(), kind: "model_unload", device: this.device, model });
  }
  inference(x: { target: Target; prompt: string; tokens: number; ttftMs: number; tokensPerSec: number; model?: string }) {
    this.emit({ ts: this.clock(), kind: "inference", device: this.device, ...x });
  }
}

export function fileSink(path: string): (line: string) => void {
  // lazy import keeps audit.ts testable without fs in unit tests
  const fs = require("node:fs");
  return (line: string) => fs.appendFileSync(path, line + "\n");
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd node && npx vitest run tests/audit.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add node/src/audit.ts node/tests/audit.test.ts
git commit -m "feat: audit logger (mandatory artifact) with tests"
```

---

### Task 4: LLM wrapper with metrics

**Files:**
- Create: `node/src/qvac-llm.ts`

Wrap `loadModel`/`completion`/`unloadModel` so every completion returns the streamed text plus measured TTFT and tokens/sec, ready to hand to the audit logger.

- [ ] **Step 1: Implement `node/src/qvac-llm.ts`**

```ts
import { loadModel, completion, unloadModel } from "@qvac/sdk";

export interface CompletionMetrics {
  text: string;
  tokens: number;
  ttftMs: number;
  tokensPerSec: number;
}

export class LlmEngine {
  private modelId: string | null = null;
  constructor(private modelSrc: unknown) {}

  async load(): Promise<void> {
    this.modelId = await loadModel({ modelSrc: this.modelSrc as any, modelType: "llm" });
  }
  async unload(): Promise<void> {
    if (this.modelId) await unloadModel({ modelId: this.modelId });
    this.modelId = null;
  }
  async *complete(history: { role: string; content: string }[]): AsyncGenerator<string, CompletionMetrics> {
    if (!this.modelId) throw new Error("model not loaded");
    const result = completion({ modelId: this.modelId, history, stream: true });
    const start = Date.now();
    let ttftMs = 0, tokens = 0, text = "";
    for await (const token of result.tokenStream) {
      if (!ttftMs) ttftMs = Date.now() - start;
      tokens++;
      text += token;
      yield token;
    }
    const secs = Math.max((Date.now() - start) / 1000, 1e-6);
    return { text, tokens, ttftMs, tokensPerSec: tokens / secs };
  }
}
```

- [ ] **Step 2: Verify it compiles**

Run: `cd node && npx tsc --noEmit`
Expected: no errors. If `completion`'s return type differs from `{ tokenStream }`, align with `node_modules/@qvac/sdk` types (per Task 0 Step 7 reference) and re-run.

- [ ] **Step 3: Commit**

```bash
git add node/src/qvac-llm.ts
git commit -m "feat: LLM engine wrapper with TTFT/tok-s metrics"
```

---

### Task 5: Provider node

**Files:**
- Create: `node/src/provider.ts`, `node/scripts/smoke-provider.ts`

The provider loads the big model and serves delegated requests over a QVAC P2P topic via `startQVACProvider`.

- [ ] **Step 1: Implement `node/src/provider.ts`**

```ts
import { startQVACProvider } from "@qvac/sdk";
import { LlmEngine } from "./qvac-llm.js";
import { AuditLogger, fileSink } from "./audit.js";
import { BIG_LLM } from "./models.js";

const TOPIC = process.env.MESH_TOPIC ?? "computepool-mesh-demo";

const audit = new AuditLogger("provider", fileSink("logs/provider.jsonl"));
const llm = new LlmEngine(BIG_LLM);
await llm.load();
audit.modelLoad("big-llm");

// Register this node as a QVAC delegated-inference provider on the topic.
// The handler signature must match the installed SDK; adjust to real API.
const provider = await startQVACProvider({ topic: TOPIC, firewall: undefined });
console.log("provider up on topic:", TOPIC);

// NOTE: wire the provider's request callback to llm.complete + audit.inference.
// Exact hook name comes from node_modules/@qvac/sdk (see Task 0 Step 7).
```

- [ ] **Step 2: Resolve the real provider request hook**

Inspect the SDK to find how a provider receives a delegated request and returns a stream:
```bash
cd node && node -e "import('@qvac/sdk').then(m=>console.log(Object.keys(m)))"
```
and read `node_modules/@qvac/sdk` typings for `startQVACProvider`. Wire its request callback to call `llm.complete(history)`, stream tokens back to the peer, and on completion call `audit.inference({ target: 'delegate', prompt, tokens, ttftMs, tokensPerSec })`. Record the resolved API shape in a comment at the top of `provider.ts`.

- [ ] **Step 3: Smoke the provider**

Run: `npm run provider`
Expected: prints `provider up on topic: computepool-mesh-demo` and `logs/provider.jsonl` contains a `model_load` line. Leave it running for Task 6.

- [ ] **Step 4: Commit**

```bash
git add node/src/provider.ts node/scripts/smoke-provider.ts
git commit -m "feat: provider node serving delegated inference over P2P"
```

---

### Task 6: Consumer node + end-to-end delegate path

**Files:**
- Create: `node/src/consumer.ts`

The consumer loads the small model, routes each request, runs locally or delegates to the provider over the same topic, and audits every call.

- [ ] **Step 1: Implement `node/src/consumer.ts`**

```ts
import { LlmEngine } from "./qvac-llm.js";
import { route } from "./router.js";
import { AuditLogger, fileSink } from "./audit.js";
import { SMALL_LLM } from "./models.js";
import type { InferRequest } from "./types.js";

const TOPIC = process.env.MESH_TOPIC ?? "computepool-mesh-demo";
const RAM_GB = Number(process.env.RAM_GB ?? "8");

const audit = new AuditLogger("consumer", fileSink("logs/consumer.jsonl"));
const local = new LlmEngine(SMALL_LLM);
await local.load();
audit.modelLoad("small-llm");

export async function handle(req: InferRequest): Promise<string> {
  const decision = route(req, { ramGB: RAM_GB, isProvider: false });
  if (decision.target === "local") {
    const gen = local.complete([{ role: "user", content: req.prompt }]);
    let r = await gen.next();
    while (!r.done) { process.stdout.write(r.value); r = await gen.next(); }
    const m = r.value;
    audit.inference({ target: "local", prompt: req.prompt, tokens: m.tokens, ttftMs: m.ttftMs, tokensPerSec: m.tokensPerSec });
    return m.text;
  }
  // delegate: open P2P client to TOPIC, send req, stream tokens back, audit.
  // Use the SDK's delegate-inference client API (resolve name per Task 0 Step 7).
  return delegateToProvider(req, audit, TOPIC);
}

async function delegateToProvider(_req: InferRequest, _audit: AuditLogger, _topic: string): Promise<string> {
  throw new Error("wire SDK delegate client here");
}
```

- [ ] **Step 2: Wire the delegate client**

Resolve the SDK's consumer-side delegated-inference call (the counterpart to `startQVACProvider`) from `node_modules/@qvac/sdk` typings. Implement `delegateToProvider` to: connect to `topic`, send the request, stream tokens to stdout, and on completion call `audit.inference({ target: 'delegate', prompt, tokens, ttftMs, tokensPerSec })`. Comment the resolved API at the function.

- [ ] **Step 3: End-to-end manual test**

With the provider from Task 5 still running, in a second shell add a temporary bottom block to `consumer.ts`:
```ts
await handle({ prompt: "Write a haiku about edge AI.", modality: "text", estTokens: 30 });           // local
await handle({ prompt: "Summarize quantum computing in 300 words.", modality: "text", estTokens: 2000 }); // delegate
```
Run: `npm run consumer`
Expected: first prompt answered locally (consumer.jsonl gets a `target:"local"` line); second streams from the provider (consumer.jsonl gets `target:"delegate"`, provider.jsonl gets an `inference` line). Remove the temporary block after verifying.

- [ ] **Step 4: Commit**

```bash
git add node/src/consumer.ts
git commit -m "feat: consumer node with local/delegate routing end-to-end"
```

---

### Task 7: RAG path on the provider

**Files:**
- Create: `node/src/qvac-rag.ts`
- Modify: `node/src/provider.ts` (register rag handler)

- [ ] **Step 1: Implement `node/src/qvac-rag.ts`**

```ts
import { loadModel, ragSaveEmbeddings, ragSearch, unloadModel } from "@qvac/sdk";
import { EMBED_MODEL } from "./models.js";

export class RagEngine {
  private modelId: string | null = null;
  async load(documents: string[]): Promise<void> {
    this.modelId = await loadModel({ modelSrc: EMBED_MODEL as any, modelType: "embeddings" });
    await ragSaveEmbeddings({ modelId: this.modelId, documents, chunk: true });
  }
  async search(query: string, topK = 3): Promise<string[]> {
    if (!this.modelId) throw new Error("rag not loaded");
    const results = await ragSearch({ modelId: this.modelId, query, topK });
    return (results as any[]).map((r) => (typeof r === "string" ? r : r.text ?? JSON.stringify(r)));
  }
  async unload(): Promise<void> {
    if (this.modelId) await unloadModel({ modelId: this.modelId });
    this.modelId = null;
  }
}
```

- [ ] **Step 2: Wire RAG into the provider**

In `provider.ts`, on startup load a small demo corpus (e.g. 5–10 short docs from `node/scripts/corpus.json`) via `RagEngine`. When a delegated request has `modality === "rag"`, run `ragSearch(req.ragQuery)`, prepend the hits to the LLM history as context, then `llm.complete`. Audit as `target: "delegate"`.

- [ ] **Step 3: Verify compile + smoke**

Run: `cd node && npx tsc --noEmit && npm run provider`
Expected: no type errors; provider log shows an extra `model_load` for the embeddings model. Adjust `ragSearch` result shape to the real SDK return type if mapping fails.

- [ ] **Step 4: Commit**

```bash
git add node/src/qvac-rag.ts node/src/provider.ts node/scripts/corpus.json
git commit -m "feat: RAG over local corpus on provider"
```

---

### Task 8: Multimodal image path on the provider

**Files:**
- Create: `node/src/qvac-vision.ts`
- Modify: `node/src/provider.ts` (register image handler)

- [ ] **Step 1: Implement `node/src/qvac-vision.ts`**

```ts
import { loadModel, completion, unloadModel } from "@qvac/sdk";
import { VISION_MODEL } from "./models.js";

export class VisionEngine {
  private modelId: string | null = null;
  async load(): Promise<void> {
    this.modelId = await loadModel({ modelSrc: VISION_MODEL as any, modelType: "llm" });
  }
  async describe(prompt: string, imagePath: string): Promise<string> {
    if (!this.modelId) throw new Error("vision not loaded");
    // Image is passed in the message per the SDK multimodal convention; align with real types.
    const result = completion({
      modelId: this.modelId,
      history: [{ role: "user", content: prompt, images: [imagePath] } as any],
      stream: false,
    });
    return (result as any).text ?? "";
  }
  async unload(): Promise<void> {
    if (this.modelId) await unloadModel({ modelId: this.modelId });
    this.modelId = null;
  }
}
```

- [ ] **Step 2: Wire vision into provider**

In `provider.ts`, when a delegated request has `modality === "image"`, call `VisionEngine.describe(req.prompt, req.imagePath)` and audit as `target: "delegate"`.

- [ ] **Step 3: Verify**

Run: `cd node && npx tsc --noEmit`
Expected: no errors. Confirm the multimodal message shape against `node_modules/@qvac/sdk` typings; fix the `images` field name if the SDK differs.

- [ ] **Step 4: Commit**

```bash
git add node/src/qvac-vision.ts node/src/provider.ts
git commit -m "feat: multimodal image path on provider"
```

---

### Task 9: OpenAI-compat HTTP shim + state API

**Files:**
- Create: `node/src/server.ts`

A Fastify server gives the dashboard a stable surface: `POST /v1/chat/completions` (routes through the consumer) and `GET /api/state` (devices + recent audit events for the UI).

- [ ] **Step 1: Implement `node/src/server.ts`**

```ts
import Fastify from "fastify";
import { handle } from "./consumer.js";
import type { InferRequest } from "./types.js";

const app = Fastify();

app.post("/v1/chat/completions", async (req, reply) => {
  const body = req.body as any;
  const last = body.messages?.[body.messages.length - 1]?.content ?? "";
  const r: InferRequest = { prompt: last, modality: "text", estTokens: Math.ceil(last.length / 4) };
  const text = await handle(r);
  return reply.send({
    object: "chat.completion",
    choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }],
  });
});

app.get("/api/state", async (_req, reply) => {
  // import the consumer + provider audit event arrays and expose recent events
  return reply.send({ devices: ["consumer", "provider"], events: globalThis.__auditEvents ?? [] });
});

const port = Number(process.env.PORT ?? 8000);
app.listen({ port, host: "0.0.0.0" }).then(() => console.log(`server on :${port}`));
```

- [ ] **Step 2: Expose audit events to the state endpoint**

In `consumer.ts`, after constructing the consumer `AuditLogger`, set `globalThis.__auditEvents = audit.events` (or export a getter the server imports). Keep it simple — the dashboard polls `/api/state`.

- [ ] **Step 3: Smoke the API**

Run (server up, provider up): `curl -s localhost:8000/v1/chat/completions -H 'content-type: application/json' -d '{"messages":[{"role":"user","content":"hello"}]}'`
Expected: JSON with a `choices[0].message.content`. `GET /api/state` returns recent audit events.

- [ ] **Step 4: Commit**

```bash
git add node/src/server.ts node/src/consumer.ts
git commit -m "feat: OpenAI-compat shim + /api/state for dashboard"
```

---

### Task 10: Reuse + rewire the Next.js dashboard

**Files:**
- Copy: computepool `frontend/` → repo `frontend/`
- Modify: `frontend/` data layer to poll `/api/state`; remove wallet/chain UI

- [ ] **Step 1: Bring in the frontend**

Source is the local computepool checkout:
```bash
cp -r "C:/Users/freed/OneDrive/Desktop/computepool/frontend" ./frontend
cd frontend && npm uninstall wagmi viem ethers 2>/dev/null; npm install
```

- [ ] **Step 2: Strip chain UI**

Remove wallet connect, Superfluid/x402/0G/INFT components and any `frontend/lib` web3 calls. Delete the `/pitch` chain claims. Grep and prune:
```bash
cd frontend && grep -rl -iE "superfluid|x402|wallet|0g|inft|usdc|chain" app components lib
```
Delete or gut each match so the app builds without web3 deps.

- [ ] **Step 3: Point the dashboard at `/api/state`**

Replace the cluster snapshot fetch with a poll of `http://localhost:8000/api/state`. Render: device list, a live feed of routing decisions (`target` + `reason`), and a per-device metrics panel (latest TTFT, tokens/sec) plus a scrolling audit-log view built from `events`.

- [ ] **Step 4: Verify build + render**

Run: `cd frontend && npm run build && npm run dev`
Expected: builds with no web3 import errors; dashboard loads and shows devices/events while the node server runs.

- [ ] **Step 5: Commit**

```bash
git add frontend
git commit -m "feat: rewire dashboard to mesh state, strip chain UI"
```

---

### Task 11: Demo script that produces the audit artifact

**Files:**
- Create: `node/scripts/demo-run.ts`, `node/logs/sample-demo-run.jsonl` (committed sample)

- [ ] **Step 1: Implement `node/scripts/demo-run.ts`**

```ts
import { handle } from "../src/consumer.js";

// Beat 1: small -> local
await handle({ prompt: "Name three benefits of on-device AI.", modality: "text", estTokens: 25 });
// Beat 2: large -> delegate
await handle({ prompt: "Explain how P2P delegated inference improves privacy, in 300 words.", modality: "text", estTokens: 2000 });
// Beat 3: rag -> delegate
await handle({ prompt: "What does the corpus say about latency?", modality: "rag", ragQuery: "latency", estTokens: 40 });
console.log("demo complete — see logs/consumer.jsonl and logs/provider.jsonl");
```

- [ ] **Step 2: Run the full demo and capture the artifact**

Run (provider + server up): `npm run demo`
Expected: three beats execute; `logs/consumer.jsonl` shows local + 2 delegate inference events with TTFT/tok-s; `logs/provider.jsonl` shows the matching provider-side events. Copy a clean run to the committed sample:
```bash
cp logs/consumer.jsonl logs/sample-demo-run.jsonl
```

- [ ] **Step 3: Commit**

```bash
git add node/scripts/demo-run.ts node/logs/sample-demo-run.jsonl
git commit -m "feat: scripted demo run + sample audit artifact"
```

---

### Task 12: Repo cleanup + license + README + submission bundle

**Files:**
- Create: `README.md`, `LICENSE`
- Delete: legacy chain + torch code

- [ ] **Step 1: Delete disqualifying legacy code**

The QVAC-Hackathon repo is built fresh in `node/` + `frontend/`, so legacy chain/torch code from computepool is simply never copied in — there is nothing to delete. Confirm none leaked:
```bash
ls contracts facilitator sponsors orchestrator worker 2>/dev/null && echo "LEAK: remove these" || echo "clean"
```
Expected: `clean`.

- [ ] **Step 2: Add Apache-2.0 LICENSE**

Run: `curl -s https://www.apache.org/licenses/LICENSE-2.0.txt -o LICENSE`
Expected: standard Apache-2.0 text in `LICENSE`.

- [ ] **Step 3: Write `README.md`**

Must contain, per mandatory rules:
- One-line pitch: QVAC P2P delegation mesh; many devices, one private AI.
- Statement that **all inference uses `@qvac/sdk`** and **no cloud AI APIs** are used.
- Architecture diagram (consumer ↔ provider over P2P + dashboard).
- **Hardware specs** for every device used in the demo (CPU, GPU, RAM, storage) — fill in real values from the build machines.
- Reproducibility: exact run order — `npm install` in `node/` and `frontend/`; `npm run provider`; `npm run server`; `frontend` `npm run dev`; `npm run demo`.
- Where the audit log lives (`node/logs/`) and a link to `sample-demo-run.jsonl`.
- Track: General Purpose. License: Apache-2.0. Demo video link (added in Step 5).

- [ ] **Step 4: Verify a cold-start reproduction**

On a clean checkout, follow the README exactly. Expected: provider + server boot, dashboard renders, `npm run demo` produces a fresh audit log. Fix any README gap found.

- [ ] **Step 5: Record + link demo video**

Record the 3-beat demo (local answer → delegated answer → dashboard metrics/audit log). Upload to YouTube **unlisted**. Paste the link into `README.md`.

- [ ] **Step 6: Commit + push**

```bash
git add README.md LICENSE
git commit -m "docs: reproducibility README, hardware specs, Apache-2.0, demo link"
git push
```

- [ ] **Step 7: Submit on DoraHacks**

Manual: create the project on DoraHacks, add team members, select track **General Purpose**, answer the mandatory questions (remote APIs: none/disclosed; audit log: yes), attach GitHub repo + unlisted video, optional build-in-public hashtag. Submit before **Jun 21 2026 23:59 UTC**.

---

## Self-Review

**Spec coverage:** Inference on `@qvac/sdk` (Tasks 0,4,5,7,8) ✓ · P2P delegation mesh (5,6) ✓ · router local-vs-delegate (2) ✓ · audit log mandatory artifact (3,11) ✓ · RAG (7) ✓ · multimodal (8) ✓ · OpenAI-compat shim (9) ✓ · dashboard reuse + chain strip (10) ✓ · Apache-2.0 + README + hardware specs + reproducibility (12) ✓ · demo video + DoraHacks submit (12) ✓ · delete chain/torch (12) ✓. General Purpose single track ✓.

**Placeholder scan:** SDK-bound tasks intentionally defer exact provider/consumer P2P hook names to `node_modules/@qvac/sdk` typings because the public docs do not publish them; each such step names the exact file to read and what to wire. This is a real external-API resolution step, not a hand-wave. All pure-logic tasks (router, audit) have complete code + tests.

**Type consistency:** `InferRequest`, `RouteDecision`, `AuditEvent`, `Target` defined once in `types.ts` and reused. `route(req, caps)` signature consistent across Task 2 and Tasks 6/router usage. `AuditLogger.inference({target,prompt,tokens,ttftMs,tokensPerSec})` shape consistent across Tasks 3, 5, 6, 7, 8. `LlmEngine.complete` returns `CompletionMetrics` used by consumer audit. Model constants centralized in `models.ts`.

## Known external-API risks (resolve during execution)

- Exact names for the **consumer-side delegate call** and the **provider request callback** are not in the public docs — resolve from installed typings (Task 0 Step 7 is the canonical reference; Tasks 5/6 cite it).
- Multimodal message field (`images`) and `ragSearch` return shape must be confirmed against the install.
- Model constant exports must be confirmed (Task 0 Step 5).
