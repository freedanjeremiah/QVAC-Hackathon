// Thin LLM wrapper over @qvac/sdk. Load the model once and keep it alive
// across requests (the SDK spawns a ~30s Bare subprocess on first load).
//
// Shapes verified against installed @qvac/sdk@0.12.2 typings:
//  - loadModel({ modelSrc, modelType }) resolves to a modelId STRING.
//  - completion(params) returns a CompletionRun with `.events` (AsyncIterable,
//    the canonical surface — `tokenStream` is deprecated) and `.final` (Promise).
//  - Token text arrives on events where `event.type === "contentDelta"` -> `event.text`.
//  - Final stats live on `final.stats` (CompletionStats), all fields OPTIONAL:
//    timeToFirstToken, tokensPerSecond, generatedTokens, backendDevice ("cpu"|"gpu").
import { loadModel, completion, unloadModel } from "@qvac/sdk";

export interface CompletionMetrics {
  text: string;
  tokens: number;
  ttftMs: number;
  tokensPerSec: number;
  device: string;
}

export class LlmEngine {
  private modelId: string | null = null;

  constructor(private modelSrc: unknown) {}

  async load() {
    this.modelId = await loadModel({
      modelSrc: this.modelSrc as any,
      modelType: "llm",
    });
  }

  async unload() {
    if (this.modelId) await unloadModel({ modelId: this.modelId });
    this.modelId = null;
  }

  async *complete(
    history: { role: string; content: string }[],
  ): AsyncGenerator<string, CompletionMetrics> {
    if (!this.modelId) throw new Error("model not loaded");
    const run = completion({ modelId: this.modelId, history, stream: true });
    let text = "";
    for await (const ev of run.events) {
      if (ev.type === "contentDelta") {
        text += ev.text;
        yield ev.text;
      }
    }
    const final = await run.final;
    // `stats` is optional and each field is optional — default to 0/"unknown".
    const s = final.stats ?? {};
    return {
      text,
      tokens: s.generatedTokens ?? 0,
      ttftMs: s.timeToFirstToken ?? 0,
      tokensPerSec: s.tokensPerSecond ?? 0,
      device: s.backendDevice ?? "unknown",
    };
  }
}
