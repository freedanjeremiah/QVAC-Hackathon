// Thin multimodal (vision) wrapper over @qvac/sdk. Loads a multimodal LLM once
// and answers single-shot image+text prompts.
//
// Shapes verified against installed @qvac/sdk@0.12.2 typings — corrections vs.
// the originally documented snippet:
//  - Multimodal models load with modelType "llm" (the load-model docs show the
//    multimodal example using modelType: "llm"; there is no separate vision alias).
//  - Image input is NOT a message `images` field. History messages carry
//    `attachments: [{ path }]` (see completionParamsSchema.history -> attachments).
//  - The aggregated assistant text on `final` is `contentText` (NOT `text`/`content`).
import { loadModel, completion, unloadModel } from "@qvac/sdk";
import { VISION_MODEL } from "./models.js";

export class VisionEngine {
  private modelId: string | null = null;

  async load() {
    this.modelId = await loadModel({
      modelSrc: VISION_MODEL as any,
      modelType: "llm",
    });
  }

  async describe(prompt: string, imagePath: string): Promise<string> {
    if (!this.modelId) throw new Error("vision not loaded");
    const run = completion({
      modelId: this.modelId,
      history: [{ role: "user", content: prompt, attachments: [{ path: imagePath }] }],
      stream: false,
    });
    const final = await run.final;
    return final.contentText ?? "";
  }

  async unload() {
    if (this.modelId) await unloadModel({ modelId: this.modelId });
    this.modelId = null;
  }
}
