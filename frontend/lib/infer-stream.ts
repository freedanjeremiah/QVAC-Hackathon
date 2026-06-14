// SSE client for /pools/{name}/infer/stream. Yields token / done / error events.
// No payment headers — the QVAC mesh routes locally or delegates over P2P.

import { BASE } from "./api";

export type InferEvent =
  | { event: "token"; request_id: string; seq: number; token_id: number; delta: string }
  | { event: "done"; request_id: string; text: string; tokens: number; elapsed_s: number; tokens_per_sec: number; pool?: string; entry_node?: string; exit_node?: string; target?: string; timings?: Record<string, number> }
  | { event: "error"; request_id?: string; error: string };

export type StreamArgs = {
  poolName: string;
  prompt: string;
  maxTokens: number;
  temperature?: number;
  apiKey: string;
  signal?: AbortSignal;
};

export async function* streamInfer(args: StreamArgs): AsyncGenerator<InferEvent> {
  const url = `${BASE}/pools/${encodeURIComponent(args.poolName)}/infer/stream`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": args.apiKey,
      Accept: "text/event-stream",
    },
    body: JSON.stringify({
      prompt: args.prompt,
      max_tokens: args.maxTokens,
      temperature: args.temperature ?? 0.0,
    }),
    signal: args.signal,
  });

  if (!res.ok || !res.body) {
    const txt = await res.text().catch(() => "");
    let detail = txt.slice(0, 800);
    try {
      const j = JSON.parse(txt);
      if (typeof j?.error === "string") detail = j.error;
    } catch { /* leave raw */ }
    throw new Error(`infer/stream HTTP ${res.status}: ${detail}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf("\n")) !== -1) {
      const line = buf.slice(0, nl);
      buf = buf.slice(nl + 1);
      if (!line.startsWith("data:")) continue;
      const payload = line.slice(5).trim();
      if (!payload) continue;
      try {
        yield JSON.parse(payload) as InferEvent;
      } catch {
        // ignore malformed
      }
    }
  }
}
