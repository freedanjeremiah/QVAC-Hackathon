import { describe, it, expect } from "vitest";
import { route, type RouteInput } from "../src/router.js";

const base: RouteInput = {
  estTokens: 100,
  modality: "text",
  ramGB: 8,
  isProvider: false,
};

describe("route", () => {
  it("small text job runs locally", () => {
    const r = route({ ...base });
    expect(r.target).toBe("local");
    expect(r.reason).toMatch(/small job/i);
  });

  it("image modality delegates", () => {
    const r = route({ ...base, modality: "image" });
    expect(r.target).toBe("delegate");
    expect(r.reason).toMatch(/vision/i);
  });

  it("rag modality delegates", () => {
    const r = route({ ...base, modality: "rag" });
    expect(r.target).toBe("delegate");
    expect(r.reason).toMatch(/rag/i);
  });

  it("large job (estTokens >= 1024) delegates", () => {
    const r = route({ ...base, estTokens: 1024 });
    expect(r.target).toBe("delegate");
    expect(r.reason).toMatch(/large job/i);
  });

  it("low RAM (< 6 GB) delegates", () => {
    const r = route({ ...base, ramGB: 4 });
    expect(r.target).toBe("delegate");
    expect(r.reason).toMatch(/ram/i);
  });

  it("provider node runs everything locally, even a huge job", () => {
    const r = route({
      estTokens: 100_000,
      modality: "image",
      ramGB: 1,
      isProvider: true,
    });
    expect(r.target).toBe("local");
    expect(r.reason).toMatch(/provider/i);
  });
});
