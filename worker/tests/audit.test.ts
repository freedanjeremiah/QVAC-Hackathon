import { describe, it, expect } from "vitest";
import { AuditLogger } from "../src/audit.js";

describe("AuditLogger", () => {
  it("records load + inference with metrics and writes JSON lines", () => {
    const sink: string[] = [];
    const log = new AuditLogger("worker-a", (l) => sink.push(l), () => "2026-06-15T00:00:00.000Z");
    log.modelLoad("small-llm");
    log.inference({ target: "local", prompt: "hi", tokens: 12, ttftMs: 80, tokensPerSec: 30 });

    expect(log.events).toHaveLength(2);
    expect(log.events[0]).toMatchObject({ kind: "model_load", device: "worker-a", model: "small-llm" });
    expect(log.events[1]).toMatchObject({ kind: "inference", target: "local", tokens: 12, ttftMs: 80, tokensPerSec: 30 });
    expect(sink).toHaveLength(2);
    expect(JSON.parse(sink[1])).toMatchObject({ kind: "inference", ts: "2026-06-15T00:00:00.000Z" });
  });

  it("records unload", () => {
    const sink: string[] = [];
    const log = new AuditLogger("worker-a", (l) => sink.push(l), () => "2026-06-15T00:00:00.000Z");
    log.modelUnload("small-llm");
    expect(log.events[0]).toMatchObject({ kind: "model_unload", model: "small-llm" });
  });
});
