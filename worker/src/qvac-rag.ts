// Thin RAG wrapper over @qvac/sdk. Loads the embedding model once and ingests
// documents into an isolated workspace, then answers similarity searches.
//
// Shapes verified against installed @qvac/sdk@0.12.2 typings — corrections vs.
// the originally documented snippet:
//  - modelType for embeddings is the alias "embeddings" (-> "llamacpp-embedding"),
//    confirmed in PUBLIC_MODEL_TYPES / embeddingsModelTypeSchema.
//  - ragSaveEmbeddings does NOT accept raw string documents + `chunk`; its
//    `documents` must be PRE-EMBEDDED docs (id/content/embedding/embeddingModelId).
//    The function that takes { modelId, documents: string[], chunk } and runs the
//    full chunk -> embed -> save pipeline is `ragIngest`. We use ragIngest here.
//  - ragSearch returns SearchResult[] = { id, content, score }[] (field is
//    `content`, not `text`). We map to `content`.
//  - Both ragIngest and ragSearch take an optional `workspace` (default "default").
//    We thread a stable per-instance workspace id so multiple engines stay isolated.
import { loadModel, ragIngest, ragSearch, ragCloseWorkspace, unloadModel } from "@qvac/sdk";
import { EMBED_MODEL } from "./models.js";

export class RagEngine {
  private modelId: string | null = null;
  private readonly workspace: string;

  constructor(workspace?: string) {
    this.workspace =
      workspace ?? `rag-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  async load(documents: string[]) {
    this.modelId = await loadModel({
      modelSrc: EMBED_MODEL as any,
      modelType: "embeddings",
    });
    await ragIngest({
      modelId: this.modelId,
      documents,
      chunk: true,
      workspace: this.workspace,
    });
  }

  async search(query: string, topK = 3): Promise<string[]> {
    if (!this.modelId) throw new Error("rag not loaded");
    const results = await ragSearch({
      modelId: this.modelId,
      query,
      topK,
      workspace: this.workspace,
    });
    return results.map((r) => r.content);
  }

  async unload() {
    // Release the workspace's in-memory resources, then unload the model.
    await ragCloseWorkspace({ workspace: this.workspace }).catch(() => {});
    if (this.modelId) await unloadModel({ modelId: this.modelId });
    this.modelId = null;
  }
}
