"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useT, FONT_DISPLAY, FONT_BODY } from "@/components/cp/theme";
import { Badge, Button, Card, RowKV } from "@/components/cp/primitives";
import { useInferState } from "@/lib/use-infer-state";
import { loadAuth } from "@/lib/auth-store";

export default function InferStep3() {
  const T = useT();
  const router = useRouter();
  const { state } = useInferState();
  const [ph, setPh] = React.useState(0);

  React.useEffect(() => {
    const id = setInterval(() => setPh((p) => p + 1), 100);
    return () => clearInterval(id);
  }, []);

  const live = state.mode === "live";

  // Defer reading browser-only storage until after mount to avoid hydration
  // mismatch (server render always sees null).
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => { setMounted(true); }, []);
  const auth = mounted ? loadAuth() : null;
  const liveBlocker = live && !auth ? "Sign in at /connect first." : null;
  const liveReady = !live || !!auth;

  return (
    <div style={{ maxWidth: 620, margin: "0 auto" }}>
      <Card padding={48}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <h2 style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 28, color: T.text1, letterSpacing: "-0.02em", margin: "0 0 28px" }}>
            Review your request
          </h2>
          <Badge kind={live ? "primary" : "amber"} label={live ? "live" : "demo"}/>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <RowKV k="Model"         v={state.modelName}/>
          <RowKV k="Pool"          v={state.poolName}/>
          <RowKV k="Max tokens"    v={String(state.maxTokens)}/>
          <RowKV k="Est. duration" v={`~${Math.round(state.maxTokens * (live ? 0.1 : 0.05))} seconds`}/>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span style={{ fontFamily: FONT_BODY, fontSize: 14, color: T.text2 }}>Routing</span>
            <span style={{ fontFamily: FONT_BODY, fontSize: 14, color: live ? T.primary : T.amber, display: "inline-flex", alignItems: "center", gap: 8 }}>
              <span style={{ width: 7, height: 7, borderRadius: 4, background: live ? T.primary : T.amber, opacity: 0.5 + 0.5 * Math.sin(ph * 0.3) }}/>
              {live ? "local-first · delegate if faster" : "demo replay"}
            </span>
          </div>
        </div>

        <div style={{ marginTop: 28, padding: 20, borderRadius: 10, background: T.surfaceWarm, fontFamily: FONT_BODY, fontSize: 15, color: T.text2, lineHeight: 1.6 }}>
          &ldquo;{state.prompt}&rdquo;
        </div>

        <div style={{ marginTop: 28, paddingTop: 20, borderTop: `1px solid ${T.border}` }}>
          <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: T.text2, marginBottom: 10, fontWeight: 500 }}>
            What happens when you run
          </div>
          {(live ? [
            "Orchestrator picks the best QVAC device for this pool",
            "Routes locally, or delegates to a faster peer over P2P",
            "POST /pools/{name}/infer/stream — tokens stream over SSE",
            "Every decision lands in the audit log on the dashboard",
          ] : [
            "Skip live infra — show the canned token stream",
            "No device contacted, no routing decision made",
            "Useful to demo the flow offline",
            "Switch to a live pool to see real routing",
          ]).map((s, i) => (
            <div key={i} style={{ display: "flex", gap: 10, padding: "4px 0", fontFamily: FONT_BODY, fontSize: 14, color: T.text2 }}>
              <span style={{ color: T.primary, fontWeight: 500 }}>{i + 1}.</span> {s}
            </div>
          ))}
        </div>

        {liveBlocker && (
          <div style={{
            marginTop: 12, padding: "10px 14px", borderRadius: 8,
            background: T.amberLight, fontFamily: FONT_BODY, fontSize: 13, color: T.amber,
          }}>
            {liveBlocker}
          </div>
        )}

        <div style={{ display: "flex", gap: 12, marginTop: 32 }}>
          <Button kind="secondary" onClick={() => router.push("/infer/setup")} style={{ flex: 1 }}>
            Back
          </Button>
          <Button kind="primary" onClick={() => router.push("/infer/active")} disabled={!liveReady} style={{ flex: 2 }}>
            {live ? "Run →" : "Run demo →"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
