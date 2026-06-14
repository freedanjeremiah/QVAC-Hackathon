/*
 * SDK API reference notes — verified against @qvac/sdk@0.12.2 installed typings
 * (node_modules/@qvac/sdk/dist/...). This file is the canonical SDK reference
 * for later tasks; corrections vs. the original documented snippet:
 *
 * 1. loadModel return type:
 *      loadModel(options): Promise<string> & { requestId: string }
 *    It resolves directly to the modelId STRING (not `{ modelId }`). So
 *    `const modelId = await loadModel({...})` is correct — modelId is a string.
 *    Signature: loadModel({ modelSrc, modelType: "llm", modelConfig?, onProgress? })
 *
 * 2. completion(params): CompletionRun — matches docs.
 *    CompletionRun exposes `events` (AsyncIterable<CompletionEvent>) and
 *    `final` (Promise<CompletionFinal>) as the CANONICAL surfaces.
 *    The `tokenStream` (AsyncGenerator<string>) used in the original snippet
 *    still exists but is DEPRECATED (it derives from `events`). We use the
 *    canonical `events` stream here and read `event.type === "contentDelta"`
 *    -> `event.text`. Token count comes from `final.stats` when available,
 *    otherwise we count contentDelta events.
 *
 * 3. unloadModel({ modelId }): Promise<void> — matches docs. On Node it
 *    auto-closes the RPC connection when the last model unloads, so the
 *    process can exit naturally.
 *
 * 4. message content: history items are { role, content } — matches docs.
 */
import { loadModel, completion, unloadModel } from "@qvac/sdk";
import { SMALL_LLM } from "../src/models.js";

const modelId = await loadModel({
  modelSrc: SMALL_LLM,
  modelType: "llm",
  onProgress: (p: unknown) => {
    // surface first-run download progress
    process.stderr.write(`\rloading: ${JSON.stringify(p)}`);
  },
});

const run = completion({
  modelId,
  history: [{ role: "user", content: "Say hello in five words." }],
  stream: true,
});

let ttft = 0;
let n = 0;
const t = Date.now();

for await (const event of run.events) {
  if (event.type === "contentDelta") {
    if (!ttft) ttft = Date.now() - t;
    n++;
    process.stdout.write(event.text);
  }
}

const final = await run.final;
const elapsedS = (Date.now() - t) / 1000;
// CompletionStats fields (verified): timeToFirstToken, tokensPerSecond,
// generatedTokens, promptTokens, cacheTokens, backendDevice.
// Prefer the SDK's own measurements; fall back to our wall-clock counts.
const stats = final.stats;
const ttftMs = stats?.timeToFirstToken ?? ttft;
const tokens = stats?.generatedTokens ?? n;
const tps = stats?.tokensPerSecond ?? tokens / elapsedS;
console.log(
  `\nTTFT_ms=${ttftMs} tokens=${tokens} toks_per_s=${Number(tps).toFixed(2)}` +
    (stats?.backendDevice ? ` device=${stats.backendDevice}` : ""),
);

await unloadModel({ modelId });
