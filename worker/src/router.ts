// Pure routing logic: decide whether THIS worker serves a request locally or
// delegates it to a peer provider over the QVAC mesh. No I/O, no SDK — kept pure
// so it is trivially unit-testable (see tests/router.test.ts).

export type Target = "local" | "delegate";

export interface RouteInput {
  /** Rough prompt size estimate (chars/4) used as a local-budget proxy. */
  estTokens: number;
  modality: "text" | "image" | "rag";
  /** This device's RAM in GB. */
  ramGB: number;
  /** True if this worker is a provider node (serves everything locally). */
  isProvider: boolean;
}

export function route(i: RouteInput): { target: Target; reason: string } {
  if (i.isProvider) return { target: "local", reason: "provider node runs everything locally" };
  if (i.modality === "image") return { target: "delegate", reason: "vision model lives on the provider" };
  if (i.modality === "rag") return { target: "delegate", reason: "RAG corpus lives on the provider" };
  if (i.estTokens >= 1024) return { target: "delegate", reason: "large job exceeds local budget" };
  if (i.ramGB < 6) return { target: "delegate", reason: "device below local RAM threshold" };
  return { target: "local", reason: "small job fits locally" };
}
