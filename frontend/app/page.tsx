"use client";

import * as React from "react";
import Link from "next/link";
import { useT, FONT_DISPLAY, FONT_BODY, FONT_MONO } from "@/components/cp/theme";
import { Badge, Button, Card } from "@/components/cp/primitives";
import { TopNav, Footer } from "@/components/cp/top-nav";
import { NetworkGraph } from "@/components/cp/network-graph";
import { useBreakpoint } from "@/lib/use-breakpoint";

export default function LandingPage() {
  const T = useT();
  const isMobile = useBreakpoint();
  const [openFaq, setOpenFaq] = React.useState<number | null>(null);

  return (
    <div style={{ background: T.bg, minHeight: "100vh" }}>
      <TopNav active="landing"/>

      {/* Hero */}
      <section style={{ padding: isMobile ? "40px 20px 24px" : "80px 64px 40px", maxWidth: 1440, margin: "0 auto" }}>
        <div style={{
          display: "grid",
          gridTemplateColumns: isMobile ? "1fr" : "1fr 760px",
          gap: isMobile ? 32 : 64,
          alignItems: "center",
        }}>
          <div>
            <Badge kind="primary" label="QVAC delegation mesh · local-first" style={{ marginBottom: 24 }}/>
            <h1 style={{
              fontFamily: FONT_DISPLAY, fontWeight: 600,
              fontSize: isMobile ? 44 : 72,
              lineHeight: 1.05,
              color: T.text1, letterSpacing: "-0.03em", margin: "0 0 24px",
            }}>
              Inference that<br/>runs local,<br/>delegates smart.
            </h1>
            <p style={{
              fontFamily: FONT_BODY,
              fontSize: isMobile ? 16 : 20,
              color: T.text2, lineHeight: 1.5, margin: "0 0 36px", maxWidth: 540,
            }}>
              Every device runs the model on-device first. When a peer can answer faster, the
              orchestrator delegates over a P2P mesh. Watch each routing decision, TTFT, and
              throughput in real time.
            </p>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
              <Link href="/infer" style={{ textDecoration: "none" }}>
                <Button kind="primary">Run inference →</Button>
              </Link>
              <Link href="/dashboard" style={{ textDecoration: "none" }}>
                <Button kind="secondary">Open dashboard</Button>
              </Link>
            </div>

            <div style={{ display: "flex", gap: isMobile ? 28 : 48, marginTop: isMobile ? 36 : 64, flexWrap: "wrap" }}>
              {([
                ["Routing", "local-first"],
                ["Transport", "P2P mesh"],
                ["Audit", "every decision"],
              ] as const).map(([k, v]) => (
                <div key={k}>
                  <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.text3, textTransform: "uppercase", letterSpacing: "0.06em" }}>{k}</div>
                  <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: isMobile ? 22 : 28, color: T.text1, marginTop: 6 }}>{v}</div>
                </div>
              ))}
            </div>
          </div>

          {/* NetworkGraph: hidden on mobile to avoid overflow */}
          {!isMobile && (
            <div style={{ position: "relative", height: 560 }}>
              <Card padding={0} style={{ overflow: "hidden", height: "100%" }}>
                <div style={{ padding: "18px 22px", borderBottom: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontFamily: FONT_BODY, fontSize: 13, color: T.text2 }}>qwen-pool-1 · live mesh</span>
                  <Badge kind="primary" label="streaming"/>
                </div>
                <NetworkGraph width={760} height={500} nodeCount={7}/>
              </Card>

              <div style={{
                position: "absolute", left: -18, top: 140,
                background: T.surface, border: `1px solid ${T.border}`, borderRadius: 12,
                padding: "12px 16px", boxShadow: "0 8px 24px rgba(0,0,0,0.08)",
                fontFamily: FONT_BODY, fontSize: 12, color: T.text2,
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ width: 6, height: 6, borderRadius: 3, background: T.primary, animation: "cp-pulse 1.6s ease-in-out infinite" }}/>
                  served locally
                </div>
                <div style={{ fontFamily: FONT_MONO, fontSize: 14, color: T.text1, fontWeight: 500, marginTop: 4, whiteSpace: "nowrap" }}>
                  18 ms TTFT
                </div>
              </div>

              <div style={{
                position: "absolute", right: -18, bottom: 120,
                background: T.surface, border: `1px solid ${T.border}`, borderRadius: 12,
                padding: "12px 16px", boxShadow: "0 8px 24px rgba(0,0,0,0.08)",
                fontFamily: FONT_BODY, fontSize: 12, color: T.text2,
              }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ width: 6, height: 6, borderRadius: 3, background: T.purple }}/>
                  delegated to peer
                </div>
                <div style={{ fontFamily: FONT_MONO, fontSize: 12, color: T.text1, marginTop: 4 }}>
                  faster · 31 tok/s
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Idle device callout */}
      <div style={{ padding: isMobile ? "0 20px" : "0 64px", maxWidth: 1440, margin: "0 auto" }}>
        <div style={{
          borderTop: `1px solid ${T.border}`,
          borderBottom: `1px solid ${T.border}`,
          padding: isMobile ? "22px 0" : "28px 0",
          textAlign: "center",
          display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
        }}>
          <span style={{ width: 7, height: 7, borderRadius: 4, background: T.primary, flexShrink: 0, animation: "cp-pulse 1.6s ease-in-out infinite" }}/>
          <p style={{
            fontFamily: FONT_DISPLAY,
            fontSize: isMobile ? 17 : 22,
            color: T.text2,
            margin: 0,
            letterSpacing: "-0.01em",
            lineHeight: 1.4,
          }}>
            Your data never has to leave the device.{" "}
            <span style={{ color: T.text1, fontWeight: 600 }}>Delegate only when it&apos;s worth it.</span>
          </p>
        </div>
      </div>

      {/* How it works */}
      <section style={{ padding: isMobile ? "48px 20px" : "80px 64px", maxWidth: 1440, margin: "0 auto" }}>
        <div style={{ marginBottom: 36 }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.text3, textTransform: "uppercase", letterSpacing: "0.08em" }}>How it works</div>
          <h2 style={{
            fontFamily: FONT_DISPLAY, fontWeight: 600,
            fontSize: isMobile ? 30 : 44,
            color: T.text1, letterSpacing: "-0.02em", margin: "8px 0 0",
          }}>
            Three steps. On-device by default.
          </h2>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3, 1fr)", gap: 16 }}>
          {([
            { n: "01", t: "Choose a model", d: "Pick from the open-source LLMs loaded across your QVAC devices. Each pool shows its devices, status, and latest performance." },
            { n: "02", t: "Run on-device", d: "The orchestrator serves the request locally whenever the device can keep up — your prompt and data stay put." },
            { n: "03", t: "Delegate if faster", d: "When a peer can answer faster, the request is delegated over the P2P mesh. Every decision is logged in the audit trail." },
          ] as const).map((s) => (
            <Card key={s.n} padding={isMobile ? 24 : 32}>
              <div style={{ fontFamily: FONT_MONO, fontSize: 13, color: T.primary, fontWeight: 500 }}>{s.n}</div>
              <div style={{ fontFamily: FONT_DISPLAY, fontSize: isMobile ? 20 : 24, fontWeight: 600, color: T.text1, marginTop: 14, letterSpacing: "-0.01em" }}>{s.t}</div>
              <div style={{ fontFamily: FONT_BODY, fontSize: 15, color: T.text2, marginTop: 12, lineHeight: 1.55 }}>{s.d}</div>
            </Card>
          ))}
        </div>
      </section>

      {/* FAQ */}
      <section style={{ padding: isMobile ? "40px 20px 48px" : "40px 64px 80px", maxWidth: 1440, margin: "0 auto" }}>
        <div style={{ marginBottom: isMobile ? 32 : 52 }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.text3, textTransform: "uppercase", letterSpacing: "0.08em" }}>Common questions</div>
          <h2 style={{
            fontFamily: FONT_DISPLAY, fontWeight: 600,
            fontSize: isMobile ? 30 : 44,
            color: T.text1, letterSpacing: "-0.02em", margin: "8px 0 0",
          }}>
            How the mesh decides.
          </h2>
        </div>

        <div style={{ maxWidth: 800, margin: "0 auto" }}>
          {([
            { q: "What does \"local-first\" mean here?", a: "Each request is served on the device that received it whenever that device can run the model fast enough. Your prompt and the data it touches stay on-device — nothing is sent to a peer unless delegation is the better choice." },
            { q: "When does it delegate to a peer?", a: "The orchestrator compares the local device's expected latency against peers on the QVAC mesh. If a peer can deliver a faster first token or higher throughput, the request is delegated over the P2P transport. The decision is recorded in the audit log as local or delegate." },
            { q: "How do I see what happened?", a: "The dashboard streams the audit ring from the orchestrator: every routing decision, the target (local or delegate), TTFT, tokens out, and tokens/sec — newest first. Per-pool performance is summarized alongside it." },
            { q: "Is there any payment or settlement involved?", a: "No. The mesh routes purely on performance. There are no wallets, tokens, or payment gating anywhere in the flow." },
            { q: "What models can I run?", a: "Any model your devices have loaded into a pool. Initialize a pool with a model, add devices, load it, and it shows up as a live pool you can run inference against." },
            { q: "How do I add a device?", a: "Start a QVAC worker with your account's API key. It registers on its next heartbeat and appears under Devices, ready to be added to a pool." },
          ] as const).map((item, i) => {
            const isOpen = openFaq === i;
            return (
              <div key={i} style={{ borderBottom: `1px solid ${T.border}` }}>
                <button
                  onClick={() => setOpenFaq(isOpen ? null : i)}
                  style={{
                    display: "flex", justifyContent: "space-between", alignItems: "center",
                    width: "100%", background: "none", border: "none", cursor: "pointer",
                    padding: "18px 0", textAlign: "left", gap: 16,
                  }}
                >
                  <span style={{ fontFamily: FONT_DISPLAY, fontSize: isMobile ? 15 : 17, fontWeight: 600, color: T.text1, lineHeight: 1.3 }}>
                    {item.q}
                  </span>
                  <span style={{
                    flexShrink: 0, width: 22, height: 22, borderRadius: 11,
                    border: `1.5px solid ${isOpen ? T.primary : T.border}`,
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontFamily: FONT_MONO, fontSize: 16, color: isOpen ? T.primary : T.text3,
                    transition: "color 0.15s, border-color 0.15s",
                  }}>
                    {isOpen ? "−" : "+"}
                  </span>
                </button>
                {isOpen && (
                  <div style={{
                    paddingBottom: 20,
                    fontFamily: FONT_BODY, fontSize: isMobile ? 14 : 15,
                    color: T.text2, lineHeight: 1.65, maxWidth: 680,
                  }}>
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* CTA */}
      <section style={{ padding: isMobile ? "24px 20px 60px" : "40px 64px 120px", maxWidth: 1440, margin: "0 auto" }}>
        <Card padding={isMobile ? 32 : 64} style={{ background: T.text1, border: "none", textAlign: "center" }}>
          <h2 style={{
            fontFamily: FONT_DISPLAY, fontWeight: 600,
            fontSize: isMobile ? 28 : 48,
            color: T.bg, letterSpacing: "-0.02em", margin: "0 0 16px",
          }}>
            Local-first inference. Smart delegation.
          </h2>
          <p style={{ fontFamily: FONT_BODY, fontSize: isMobile ? 15 : 18, color: T.text3, margin: "0 0 32px", maxWidth: 560, marginLeft: "auto", marginRight: "auto" }}>
            Every request is routed for speed and logged for audit. No chain, no payments — just the QVAC mesh.
          </p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center" }}>
            <Link href="/infer" style={{ textDecoration: "none" }}>
              <Button kind="primary">Run your first inference →</Button>
            </Link>
          </div>
        </Card>
      </section>

      <Footer/>
    </div>
  );
}
