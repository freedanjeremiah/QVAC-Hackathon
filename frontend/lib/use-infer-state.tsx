"use client";

import * as React from "react";

export type InferMode = "demo" | "live";

export type InferState = {
  mode: InferMode;
  /** Real pool name (live mode) or canned label (demo mode). */
  poolName: string;
  /** Pool's model name, e.g. "Qwen/Qwen2.5-3B-Instruct". */
  model: string;
  /** Display label, e.g. "Qwen3-4B-Instruct". */
  modelName: string;
  /** Free-form user prompt. */
  prompt: string;
  /** Cap on max_tokens for live runs. */
  maxTokens: number;

  // populated by /infer/active as the SSE stream completes
  output?: string;
  durationMs?: number;
  tokens?: number;
  /** Routing decision for this run: "local" or "delegate". */
  target?: string | null;
  errorMsg?: string;

  /** Pool worker assignments: [{node_id, role, layers:[start,end]}, …]. */
  assignments?: { node_id: string; role: "entry" | "exit"; layers: [number, number] }[] | null;
};

const DEFAULTS: InferState = {
  mode: "demo",
  poolName: "qwen-pool-1",
  model: "Qwen/Qwen2.5-3B-Instruct",
  modelName: "Qwen3-4B-Instruct",
  prompt: "Explain how attention works in transformers, simply.",
  maxTokens: 64,
};

const InferCtx = React.createContext<{
  state: InferState;
  setState: React.Dispatch<React.SetStateAction<InferState>>;
} | null>(null);

export function InferProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = React.useState<InferState>(DEFAULTS);
  const value = React.useMemo(() => ({ state, setState }), [state]);
  return <InferCtx.Provider value={value}>{children}</InferCtx.Provider>;
}

export function useInferState() {
  const v = React.useContext(InferCtx);
  if (!v) throw new Error("useInferState must be used inside <InferProvider>");
  return v;
}
