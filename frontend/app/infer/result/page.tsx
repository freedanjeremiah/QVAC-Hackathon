"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useT, FONT_DISPLAY, FONT_BODY, FONT_MONO } from "@/components/cp/theme";
import { Badge, Button, Card, RowKV } from "@/components/cp/primitives";
import { useInferState } from "@/lib/use-infer-state";

const FALLBACK_TEXT = `Attention is how a transformer decides what to focus on.

For each token in the input, the model computes three vectors: a query, a key, and a value.`;

export default function InferStep5() {
  const T = useT();
  const router = useRouter();
  const { state } = useInferState();
  const live = state.mode === "live";
  const output = state.output ?? FALLBACK_TEXT;
  const tokens = state.tokens ?? (live ? 0 : 312);
  const durSec = (state.durationMs ?? (live ? 0 : 28400)) / 1000;
  const tps = durSec > 0 && tokens ? tokens / durSec : null;
  const target = state.target ?? "local";
  const isDelegate = target === "delegate";

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 24 }}>
        <div style={{
          width: 36, height: 36, borderRadius: 18, background: T.primary,
          display: "flex", alignItems: "center", justifyContent: "center",
          color: "#fff", fontSize: 18, fontWeight: 600,
        }}>✓</div>
        <div>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 28, fontWeight: 600, color: T.text1, letterSpacing: "-0.02em" }}>
            Inference complete
          </div>
          <div style={{ fontFamily: FONT_BODY, fontSize: 14, color: T.text2, marginTop: 2 }}>
            {durSec.toFixed(1)}s · {tokens} tokens · {live ? `routed ${target}` : "demo run"}
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 20 }}>
        <Card padding={32}>
          <div style={{ display: "flex", justifyContent: "space-between" }}>
            <span style={{ fontFamily: FONT_DISPLAY, fontSize: 13, fontWeight: 500, color: T.text2, textTransform: "uppercase", letterSpacing: "0.04em" }}>Output</span>
            <Button kind="secondary" onClick={() => navigator.clipboard?.writeText(output)}>Copy</Button>
          </div>
          <div style={{ marginTop: 20, fontFamily: FONT_MONO, fontSize: 15, color: T.text1, lineHeight: 1.65, whiteSpace: "pre-wrap" }}>
            {output}
          </div>
        </Card>

        <Card padding={32}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
            <h3 style={{ fontFamily: FONT_DISPLAY, fontSize: 20, fontWeight: 600, color: T.text1, margin: 0 }}>Job receipt</h3>
            <Badge kind={isDelegate ? "purple" : "primary"} label={target}/>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <RowKV k="Pool"       v={state.poolName}/>
            <RowKV k="Model"      v={state.modelName}/>
            <RowKV k="Duration"   v={`${durSec.toFixed(2)} seconds`}/>
            <RowKV k="Tokens"     v={`${tokens} output`}/>
            <RowKV k="Throughput" v={tps != null ? `${tps.toFixed(1)} tok/s` : "—"}/>
            <RowKV k="Routing"    v={isDelegate ? "delegated to peer (P2P)" : "served locally"}/>
          </div>

          <div style={{ marginTop: 24, paddingTop: 18, borderTop: `1px solid ${T.border}` }}>
            <div style={{ fontFamily: FONT_BODY, fontSize: 12, color: T.text2, marginBottom: 10, textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Audit
            </div>
            <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: T.text2, lineHeight: 1.55 }}>
              This run is recorded in the orchestrator audit log with its routing decision
              ({isDelegate ? "delegate" : "local"}), TTFT, and throughput. See it on the{" "}
              <a href="/dashboard" style={{ color: T.primary, textDecoration: "none" }}>dashboard</a>.
            </div>
          </div>

          <Button kind="primary" full style={{ marginTop: 20 }} onClick={() => router.push("/infer")}>
            Run another →
          </Button>
        </Card>
      </div>
    </div>
  );
}
