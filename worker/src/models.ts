// Real model constants verified against the installed @qvac/sdk@0.12.2 export keys
// (see `node -e "import('@qvac/sdk')..."` output recorded in Task 0).
//
// SMALL_LLM  -> QWEN3_600M_INST_Q4 : smallest available LLM (addon "llm",
//               engine "llamacpp-completion", ~382 MB, params "600M").
//               Smaller than the docs-referenced LLAMA_3_2_1B_INST_Q4_0 (~773 MB).
// BIG_LLM    -> placeholder == SMALL_LLM until a larger model is chosen.
// EMBED_MODEL-> GTE_LARGE_FP16 (the docs-referenced embedding model; verified real).
//               (A smaller option, EMBEDDINGGEMMA_300M_Q4_0, also exists.)
// VISION_MODEL-> GEMMA4_2B_MULTIMODAL_Q4_K_M : smallest Gemma multimodal LLM.
//               (QWEN3VL_2B_MULTIMODAL_Q4_K is an alternative.)
import {
  QWEN3_600M_INST_Q4,
  GTE_LARGE_FP16,
  GEMMA4_2B_MULTIMODAL_Q4_K_M,
} from "@qvac/sdk";

export const SMALL_LLM = QWEN3_600M_INST_Q4;
export const BIG_LLM = SMALL_LLM; // placeholder until a larger model is chosen
export const EMBED_MODEL = GTE_LARGE_FP16;
export const VISION_MODEL = GEMMA4_2B_MULTIMODAL_Q4_K_M;
