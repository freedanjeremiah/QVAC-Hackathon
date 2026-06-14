"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useT, FONT_DISPLAY, FONT_BODY, FONT_MONO } from "@/components/cp/theme";
import { Badge, Button, Card, FlowLine } from "@/components/cp/primitives";
import { useInferState } from "@/lib/use-infer-state";
import { streamInfer } from "@/lib/infer-stream";
import { loadAuth } from "@/lib/auth-store";
import { saveJob } from "@/lib/job-history";

const DEMO_TEXT = `Attention is how a transformer decides what to focus on.

For each token in the input, the model computes three vectors: a query, a key, and a value. The query asks "what am I looking for?" — the keys describe "what each other token offers" — the values are "what gets passed forward."

Token i's output is a weighted sum of every other token's value, where the weights come from how well token i's query matches each token's key.

This means every token can directly attend to every other token, regardless of distance. That's the breakthrough.`;

export default function InferStep4() {
  const T = useT();
  const router = useRouter();
  const { state, setState } = useInferState();

  const live = state.mode === "live";
  const [output, setOutput] = React.useState("");
  const [tokens, setTokens] = React.useState(0);
  const [tps, setTps] = React.useState<number | null>(null);
  const [target, setTarget] = React.useState<string | null>(null);
  const [tickN, setTickN] = React.useState(0);
  const [phase, setPhase] = React.useState<"connecting" | "streaming" | "done" | "error">("connecting");
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  React.useEffect(() => {
    const id = setInterval(() => setTickN((n) => n + 1), 16);
    return () => clearInterval(id);
  }, []);

  // ── Demo branch ─────────────────────────────────────────────
  React.useEffect(() => {
    if (live) return;
    let chars = 0;
    setPhase("streaming");
    setTarget("local");
    const id = setInterval(() => {
      chars = Math.min(chars + 8, DEMO_TEXT.length);
      setOutput(DEMO_TEXT.slice(0, chars));
      if (chars >= DEMO_TEXT.length) clearInterval(id);
    }, 60);
    const finishTimer = setTimeout(() => {
      setState((s) => ({ ...s, output: DEMO_TEXT, durationMs: 9000, tokens: 60, target: "local" }));
      setPhase("done");
      router.push("/infer/result");
    }, 9000);
    return () => {
      clearInterval(id);
      clearTimeout(finishTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  // ── Live branch ─────────────────────────────────────────────
  React.useEffect(() => {
    if (!live) return;
    const auth = loadAuth();
    if (!auth) {
      setErrorMsg("missing auth — sign in at /connect");
      setPhase("error");
      return;
    }
    const ac = new AbortController();
    const startedAt = Date.now();
    let cancelled = false;
    setPhase("streaming");

    (async () => {
      try {
        let acc = "";
        let tk = 0;
        let perSec: number | null = null;
        let tgt: string | null = null;
        let requestId = "";
        for await (const ev of streamInfer({
          poolName: state.poolName,
          prompt: state.prompt,
          maxTokens: state.maxTokens,
          temperature: 0,
          apiKey: auth.apiKey,
          signal: ac.signal,
        })) {
          if (cancelled) return;
          if (ev.event === "token") {
            acc += ev.delta;
            tk += 1;
            if (ev.request_id) requestId = ev.request_id;
            setOutput(acc);
            setTokens(tk);
          } else if (ev.event === "done") {
            acc = ev.text || acc;
            tk = ev.tokens ?? tk;
            perSec = ev.tokens_per_sec ?? perSec;
            tgt = ev.target ?? tgt;
            requestId = ev.request_id || requestId;
            setOutput(acc);
            setTokens(tk);
            setTps(perSec);
            if (tgt) setTarget(tgt);
            setPhase("done");
          } else if (ev.event === "error") {
            setErrorMsg(ev.error);
            setPhase("error");
          }
        }
        if (cancelled) return;
        const durMs = Date.now() - startedAt;
        saveJob({
          request_id: requestId || crypto.randomUUID(),
          pool: state.poolName,
          model: state.modelName,
          prompt: state.prompt,
          status: "complete",
          tokens: tk,
          duration_s: durMs / 1000,
          tokens_per_sec: perSec ?? undefined,
          target: tgt ?? undefined,
          output: acc,
          ts: Date.now(),
        });
        setState((s) => ({
          ...s, output: acc, tokens: tk, durationMs: durMs, target: tgt,
        }));
        setTimeout(() => {
          if (!cancelled) router.push("/infer/result");
        }, 500);
      } catch (e) {
        const name = (e as Error).name;
        if (cancelled || name === "AbortError" || name === "TypeError") return;
        setErrorMsg((e as Error).message);
        setPhase("error");
        saveJob({
          request_id: crypto.randomUUID(),
          pool: state.poolName,
          model: state.modelName,
          prompt: state.prompt,
          status: "error",
          error: (e as Error).message,
          ts: Date.now(),
        });
      }
    })();
    return () => {
      cancelled = true;
      ac.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  const isDelegate = target === "delegate";

  return (
    <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 20 }}>
      <Card padding={32} style={{ minHeight: 560 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontFamily: FONT_DISPLAY, fontSize: 13, fontWeight: 500, color: T.text2, textTransform: "uppercase", letterSpacing: "0.04em" }}>Output</span>
          <Badge kind={phase === "error" ? "red" : phase === "done" ? "purple" : "primary"} label={phaseLabel(phase)}/>
        </div>
        <div style={{ marginTop: 20, fontFamily: FONT_MONO, fontSize: 15, color: T.text1, lineHeight: 1.65, whiteSpace: "pre-wrap" }}>
          {output}
          {(phase === "streaming" || phase === "connecting") && (
            <span style={{
              display: "inline-block", width: 8, height: 18, background: T.primary,
              marginLeft: 2, verticalAlign: "-3px",
              opacity: Math.sin(tickN * 0.3) > 0 ? 1 : 0.2,
            }}/>
          )}
        </div>
        {errorMsg && (
          <div style={{ marginTop: 20, padding: "10px 14px", background: T.redLight, borderLeft: `3px solid ${T.red}`, borderRadius: 6, fontFamily: FONT_MONO, fontSize: 12, color: T.red }}>
            {errorMsg}
          </div>
        )}
      </Card>

      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <Card padding={0} style={{ overflow: "hidden" }}>
          <div style={{ padding: "14px 22px", borderBottom: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontFamily: FONT_DISPLAY, fontSize: 13, fontWeight: 500, color: T.text2, textTransform: "uppercase", letterSpacing: "0.04em" }}>Routing</span>
            <Badge kind={isDelegate ? "purple" : "primary"} label={target ?? "deciding…"}/>
          </div>
          <svg width="100%" viewBox="0 0 380 180" style={{ display: "block" }}>
            <defs>
              <pattern id="cp-grid-mini" width="20" height="20" patternUnits="userSpaceOnUse">
                <path d="M 20 0 L 0 0 0 20" fill="none" stroke={T.border} strokeWidth="0.5" opacity="0.5"/>
              </pattern>
            </defs>
            <rect width="380" height="180" fill="url(#cp-grid-mini)"/>
            <FlowLine d={`M 300 90 Q 200 90, 90 90`}/>
            <circle cx={300} cy={90} r="18" fill={T.text1}/>
            <text x={300} y={124} textAnchor="middle" fontFamily={FONT_BODY} fontSize="11" fill={T.text2}>orchestrator</text>
            <circle cx={90} cy={90} r={16 + 2 * Math.sin(tickN * 0.1)} fill={isDelegate ? T.purpleLight : T.primaryLight} opacity="0.6"/>
            <circle cx={90} cy={90} r="13" fill={isDelegate ? T.purple : T.primary}/>
            <text x={90} y={68} textAnchor="middle" fontFamily={FONT_BODY} fontSize="11" fontWeight="500" fill={T.text1}>{isDelegate ? "peer" : "local"}</text>
            <text x={90} y={120} textAnchor="middle" fontFamily={FONT_MONO} fontSize="9" fill={T.text3}>{state.poolName}</text>
            {[0, 1, 2].map((i) => {
              const php = ((tickN * 0.012 + i * 0.33) % 1);
              const x = 300 + (90 - 300) * php;
              return <circle key={"p" + i} cx={x} cy={90} r="2.5" fill={isDelegate ? T.purple : T.primary} opacity={1 - php * 0.5}/>;
            })}
          </svg>
        </Card>

        <Card padding={24}>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 13, fontWeight: 500, color: T.text2, textTransform: "uppercase", letterSpacing: "0.04em", marginBottom: 16 }}>Metrics</div>
          <Metric k="Tokens" v={String(tokens)}/>
          <div style={{ height: 8 }}/>
          <Metric k="Throughput" v={tps != null ? `${tps.toFixed(1)} tok/s` : "—"}/>
          <div style={{ height: 8 }}/>
          <Metric k="Decision" v={target ?? "deciding…"}/>
          <Button kind="destructive" full style={{ marginTop: 18 }} onClick={() => router.push("/infer")}>
            Cancel inference
          </Button>
        </Card>
      </div>
    </div>
  );
}

function Metric({ k, v }: { k: string; v: string }) {
  const T = useT();
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
      <span style={{ fontFamily: FONT_BODY, fontSize: 13, color: T.text2 }}>{k}</span>
      <span style={{ fontFamily: FONT_MONO, fontSize: 16, fontWeight: 500, color: T.text1 }}>{v}</span>
    </div>
  );
}

function phaseLabel(phase: string): string {
  return ({
    connecting: "connecting",
    streaming:  "streaming",
    done:       "done",
    error:      "error",
  } as Record<string, string>)[phase] ?? phase;
}
