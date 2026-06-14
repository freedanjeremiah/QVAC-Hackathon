import { appendFileSync } from "node:fs";

export type Target = "local" | "delegate";

export interface AuditEvent {
  ts: string;
  kind: "model_load" | "model_unload" | "inference";
  device: string;
  model?: string;
  target?: Target;
  prompt?: string;
  tokens?: number;
  ttftMs?: number;
  tokensPerSec?: number;
}

export class AuditLogger {
  readonly events: AuditEvent[] = [];

  constructor(
    private device: string,
    private sink: (line: string) => void,
    private clock: () => string = () => new Date().toISOString(),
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
  return (line: string) => appendFileSync(path, line + "\n");
}
