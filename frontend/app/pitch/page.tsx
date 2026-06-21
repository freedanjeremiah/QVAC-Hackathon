"use client";
/* eslint-disable @next/next/no-img-element */

import * as React from "react";
import Link from "next/link";

const { useEffect, useRef, useState, useCallback } = React;

// QVAC mesh palette. No chain accents — colors are semantic:
//   ACCENT*  = QVAC brand indigo
//   LOCAL    = served on-device
//   CYAN     = delegated to a peer over P2P
//   GOLD     = audit / metrics
const ACCENT = "#A5B4FC";
const ACCENT_DEEP = "#6366F1";
const ACCENT_BRIGHT = "#818CF8";
const LOCAL = "#34D399";
const CYAN = "#22D3EE";
const GOLD = "#FBBF24";
const RED = "#F87171";
const BG = "#0A0A0F";
const SURFACE = "#13131A";
const SURFACE_2 = "#1A1A22";
const BORDER = "#26262E";
const TEXT2 = "#A8A39A";
const TEXT3 = "#6E6A62";
const FONT_DISPLAY = "var(--font-display), 'Sora', system-ui, sans-serif";
const FONT_BODY = "var(--font-body), 'Instrument Sans', system-ui, sans-serif";
const FONT_MONO = "var(--font-mono), 'JetBrains Mono', ui-monospace, monospace";

function Eyebrow({ children, color = ACCENT }: { children: React.ReactNode; color?: string }) {
  return (
    <div style={{
      fontFamily: FONT_MONO, fontSize: 12, color, fontWeight: 500,
      letterSpacing: "0.18em", textTransform: "uppercase",
    }}>{children}</div>
  );
}

function Pill({ children, color = ACCENT, bg }: { children: React.ReactNode; color?: string; bg?: string }) {
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 6,
      padding: "4px 10px", borderRadius: 999,
      background: bg || `${color}1A`, color,
      fontFamily: FONT_MONO, fontSize: 11, fontWeight: 500,
      letterSpacing: "0.04em",
    }}>
      <span style={{ width: 6, height: 6, borderRadius: 3, background: color, animation: "pitch-pulse 1.6s ease-in-out infinite" }}/>
      {children}
    </span>
  );
}

function Stat({ value, label, color = ACCENT, sub }: { value: string; label: string; color?: string; sub?: string }) {
  return (
    <div>
      <div className="pitch-stat" style={{
        fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 64, color,
        letterSpacing: "-0.04em", lineHeight: 0.95,
      }}>{value}</div>
      <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: TEXT3, textTransform: "uppercase", letterSpacing: "0.08em", marginTop: 10 }}>
        {label}
      </div>
      {sub && <div style={{ fontFamily: FONT_BODY, fontSize: 14, color: TEXT2, marginTop: 6 }}>{sub}</div>}
    </div>
  );
}

function SectionHeader({ name, eyebrow, color }: { name: string; eyebrow: string; color: string }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 18, marginBottom: 22 }}>
      <div style={{ position: "relative", width: 64, height: 64, flexShrink: 0 }}>
        <div style={{
          position: "absolute", inset: -10, borderRadius: 20,
          background: `radial-gradient(circle, ${color}33, transparent 70%)`,
          animation: "pitch-pulse 2.4s ease-in-out infinite",
        }}/>
        <div style={{ width: 64, height: 64, borderRadius: 14, position: "relative", border: `1px solid ${BORDER}`, background: SURFACE_2, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 22, color }}>
          {name.trim().charAt(0).toUpperCase()}
        </div>
      </div>
      <div>
        <Eyebrow color={color}>{eyebrow}</Eyebrow>
        <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 26, color: "#F4F4F0", marginTop: 6, letterSpacing: "-0.01em" }}>{name}</div>
      </div>
    </div>
  );
}

function RepoBadge({ label, status = "shipped", color, href }: { label: string; status?: "open" | "live" | "shipped"; color: string; href?: string }) {
  const dot = status === "live" ? LOCAL : status === "shipped" ? "#34D399" : color;
  const inner = (
    <>
      <span style={{ width: 7, height: 7, borderRadius: 4, background: dot, animation: "pitch-pulse 1.6s ease-in-out infinite" }}/>
      <span style={{ color }}>{label}</span>
      <span style={{ color: TEXT3, textTransform: "uppercase", letterSpacing: "0.08em", fontSize: 10 }}>· {status}</span>
      {href && <span style={{ color: TEXT3, fontSize: 11, marginLeft: 2 }}>↗</span>}
    </>
  );
  const baseStyle: React.CSSProperties = {
    display: "inline-flex", alignItems: "center", gap: 8,
    padding: "5px 10px", borderRadius: 6,
    background: `${color}11`, border: `1px solid ${color}33`,
    fontFamily: FONT_MONO, fontSize: 11, color: "#F4F4F0",
    textDecoration: "none", cursor: href ? "pointer" : "default",
  };
  if (href) {
    return <a href={href} target="_blank" rel="noopener noreferrer" style={baseStyle}>{inner}</a>;
  }
  return <span style={baseStyle}>{inner}</span>;
}

function InnovCard({ children, color, style }: { children: React.ReactNode; color: string; style?: React.CSSProperties }) {
  return (
    <div style={{
      background: SURFACE,
      border: `1px solid ${BORDER}`,
      borderTop: `2px solid ${color}`,
      borderRadius: 14, padding: 20,
      display: "flex", flexDirection: "column", gap: 12,
      position: "relative", overflow: "hidden",
      ...style,
    }}>
      <div style={{
        position: "absolute", top: -40, right: -40, width: 120, height: 120,
        background: `radial-gradient(circle, ${color}22, transparent 70%)`,
        pointerEvents: "none",
      }}/>
      {children}
    </div>
  );
}

function useTick(ms = 16) {
  const [t, setT] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setT(x => x + ms / 1000), ms);
    return () => clearInterval(id);
  }, [ms]);
  return t;
}

// Mesh of devices around a coordinator — the QVAC mesh.
function AtlasSVG() {
  const t = useTick();
  const cx = 280, cy = 250, R = 170;
  const nodes = Array.from({ length: 8 }, (_, i) => {
    const a = (Math.PI * 2 * i) / 8 + t * 0.08;
    return {
      x: cx + R * Math.cos(a),
      y: cy + R * Math.sin(a) * 0.85,
      r: 11 + 2 * Math.sin(t * 1.2 + i),
      i,
    };
  });
  return (
    <svg width="560" height="500" viewBox="0 0 560 500" style={{ display: "block", maxWidth: "100%", height: "auto" }}>
      <defs>
        <radialGradient id="hg" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={ACCENT_BRIGHT} stopOpacity="0.18"/>
          <stop offset="60%" stopColor={ACCENT_BRIGHT} stopOpacity="0.04"/>
          <stop offset="100%" stopColor={ACCENT_BRIGHT} stopOpacity="0"/>
        </radialGradient>
        <pattern id="hgrid" width="36" height="36" patternUnits="userSpaceOnUse">
          <path d="M 36 0 L 0 0 0 36" fill="none" stroke="#26262E" strokeWidth="0.5"/>
        </pattern>
      </defs>
      <rect width="560" height="500" fill="url(#hgrid)" opacity="0.4"/>
      <circle cx={cx} cy={cy} r={R * 1.4} fill="url(#hg)"/>
      <ellipse cx={cx} cy={cy} rx={R} ry={R * 0.85} fill="none" stroke={ACCENT} strokeOpacity="0.18" strokeDasharray="2 4"/>
      {nodes.map(n => (
        <line key={"e" + n.i} x1={cx} y1={cy} x2={n.x} y2={n.y} stroke={ACCENT} strokeOpacity="0.22"/>
      ))}
      {nodes.filter((_, i) => i % 2 === 0).map(n => (
        <line key={"f" + n.i} x1={cx} y1={cy} x2={n.x} y2={n.y} stroke={ACCENT_BRIGHT} strokeWidth="1.2" strokeDasharray="6 4" className="pitch-flow"/>
      ))}
      {nodes.map(n => (
        <g key={"n" + n.i}>
          <circle cx={n.x} cy={n.y} r={n.r + 8} fill={ACCENT_BRIGHT} fillOpacity="0.12"/>
          <circle cx={n.x} cy={n.y} r={n.r} fill={ACCENT_BRIGHT}/>
        </g>
      ))}
      {nodes.map(n => {
        const phase = ((t * 0.5 + n.i * 0.3) % 1);
        return <circle key={"p" + n.i} cx={cx + (n.x - cx) * phase} cy={cy + (n.y - cy) * phase} r="3" fill={LOCAL} opacity={1 - phase * 0.4}/>;
      })}
      <circle cx={cx} cy={cy} r={36 + 2 * Math.sin(t * 1.4)} fill={ACCENT_DEEP} fillOpacity="0.16"/>
      <circle cx={cx} cy={cy} r="26" fill={ACCENT_BRIGHT}/>
      <text x={cx} y={cy + 5} textAnchor="middle" fontFamily={FONT_DISPLAY} fontSize="20" fontWeight="600" fill={BG}>◆</text>
    </svg>
  );
}

// Problem: private data leaving every device for a single cloud.
function ProblemSVG() {
  const t = useTick();
  return (
    <svg width="520" height="360" viewBox="0 0 640 440" style={{ display: "block", maxWidth: "100%", height: "auto" }}>
      <rect x="220" y="80" width="200" height="120" rx="14" fill={SURFACE_2} stroke={BORDER}/>
      <text x="320" y="130" textAnchor="middle" fontFamily={FONT_MONO} fontSize="13" fill={RED}>CLOUD AI API</text>
      <text x="320" y="158" textAnchor="middle" fontFamily={FONT_BODY} fontSize="11" fill={TEXT3}>your prompts + data leave the device</text>
      <text x="320" y="178" textAnchor="middle" fontFamily={FONT_BODY} fontSize="11" fill={TEXT3}>metered per token · needs connectivity</text>
      {[0, 1, 2, 3, 4].map(i => {
        const x = 60 + i * 120;
        return (
          <g key={i}>
            <rect x={x - 26} y="320" width="52" height="52" rx="10" fill={SURFACE} stroke={BORDER}/>
            <text x={x} y="350" textAnchor="middle" fontFamily={FONT_MONO} fontSize="11" fill={TEXT2}>dev</text>
            <line x1={x} y1="320" x2="320" y2="200" stroke={RED} strokeOpacity="0.4" strokeDasharray="3 3"/>
            <text x={x} y="396" textAnchor="middle" fontFamily={FONT_MONO} fontSize="10" fill={TEXT3}>private data</text>
          </g>
        );
      })}
      {[0, 1, 2, 3, 4].map(i => {
        const x = 60 + i * 120;
        const phase = ((t * 0.15 + i * 0.2) % 1);
        return (
          <text key={"d" + i} x={x - (x - 320) * phase} y={320 - phase * 120} fontFamily={FONT_MONO} fontSize="13" fill={RED} opacity={0.6 - phase * 0.5} textAnchor="middle">↑</text>
        );
      })}
    </svg>
  );
}

// Architecture: router decides local vs delegate over QVAC P2P, with fallback.
function ArchitectureSVG() {
  const t = useTick();
  const W = 780, H = 500;
  const localX = 200, peerX = 580, midY = 230;
  const fwd = (t * 0.6) % 1;
  const back = (t * 0.6 + 0.5) % 1;
  return (
    <svg width="640" height="410" viewBox={`0 0 ${W} ${H}`} style={{ display: "block", maxWidth: "100%", height: "auto" }}>
      <defs>
        <pattern id="agrid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M 40 0 L 0 0 0 40" fill="none" stroke={BORDER} strokeWidth="0.5"/>
        </pattern>
        <linearGradient id="rambar" x1="0%" x2="100%">
          <stop offset="0%" stopColor={ACCENT_BRIGHT}/>
          <stop offset="100%" stopColor={ACCENT_DEEP}/>
        </linearGradient>
      </defs>
      <rect width={W} height={H} fill="url(#agrid)" opacity="0.4"/>

      <text x={W / 2} y={56} textAnchor="middle" fontFamily={FONT_MONO} fontSize="11" fill={TEXT3} letterSpacing="0.18em">@QVAC/SDK · LOCAL LLM · RAG · VISION</text>

      {([
        { x: localX, label: "consumer device", slice: "router: local vs delegate", ram: 8, tag: "SMALL_LLM · on-device", color: LOCAL },
        { x: peerX,  label: "peer provider",   slice: "serves model over P2P", ram: 16, tag: "BIG_LLM · startQVACProvider", color: CYAN },
      ]).map((g, i) => (
        <g key={i}>
          <rect x={g.x - 110} y={midY - 80} width="220" height="190" rx="14" fill={SURFACE} stroke={ACCENT_DEEP} strokeOpacity="0.55" strokeWidth="1.5"/>
          <text x={g.x} y={midY - 56} textAnchor="middle" fontFamily={FONT_DISPLAY} fontSize="14" fontWeight="600" fill={g.color}>{g.label}</text>
          <text x={g.x} y={midY - 38} textAnchor="middle" fontFamily={FONT_MONO} fontSize="10" fill={TEXT2}>{g.tag}</text>
          <rect x={g.x - 80} y={midY - 22} width="160" height="46" rx="6" fill={SURFACE_2} stroke={BORDER}/>
          <text x={g.x} y={midY + 6} textAnchor="middle" fontFamily={FONT_MONO} fontSize="11" fill="#F4F4F0">{g.slice}</text>
          <text x={g.x - 80} y={midY + 50} fontFamily={FONT_MONO} fontSize="9" fill={TEXT3}>RAM</text>
          <rect x={g.x - 80} y={midY + 58} width="160" height="8" rx="4" fill={SURFACE_2}/>
          <rect x={g.x - 80} y={midY + 58} width={160 * (g.ram / 16)} height="8" rx="4" fill="url(#rambar)"/>
          <text x={g.x + 80} y={midY + 50} textAnchor="end" fontFamily={FONT_MONO} fontSize="9" fill={TEXT2}>{g.ram} GB</text>
          <circle cx={g.x + 86} cy={midY - 56} r="4" fill={g.color} opacity={0.5 + 0.5 * Math.sin(t * 4 + i * 1.6)}/>
        </g>
      ))}

      <text x={(localX + peerX) / 2} y={midY - 38} textAnchor="middle" fontFamily={FONT_MONO} fontSize="11" fill={CYAN} letterSpacing="0.1em">delegate · QVAC P2P</text>
      <line x1={localX + 110} y1={midY - 14} x2={peerX - 110} y2={midY - 14} stroke={CYAN} strokeWidth="1.5" strokeDasharray="6 4" className="pitch-flow"/>
      <polygon points={`${peerX - 110},${midY - 19} ${peerX - 100},${midY - 14} ${peerX - 110},${midY - 9}`} fill={CYAN}/>
      <rect x={localX + 110 + (peerX - 110 - localX - 110) * fwd - 14} y={midY - 22} width="28" height="14" rx="3" fill={CYAN} opacity={0.85}/>
      <text x={localX + 110 + (peerX - 110 - localX - 110) * fwd} y={midY - 12} textAnchor="middle" fontFamily={FONT_MONO} fontSize="9" fill={BG} fontWeight="500">job</text>

      <line x1={peerX - 110} y1={midY + 18} x2={localX + 110} y2={midY + 18} stroke={GOLD} strokeWidth="1.5" strokeDasharray="6 4" className="pitch-flow"/>
      <polygon points={`${localX + 110},${midY + 13} ${localX + 100},${midY + 18} ${localX + 110},${midY + 23}`} fill={GOLD}/>
      <text x={(localX + peerX) / 2} y={midY + 42} textAnchor="middle" fontFamily={FONT_MONO} fontSize="11" fill={GOLD} letterSpacing="0.1em">tokens stream back · SSE</text>
      <circle cx={peerX - 110 - (peerX - 110 - localX - 110) * back} cy={midY + 18} r="5" fill={GOLD}/>

      <g>
        <rect x={W / 2 - 90} y={H - 90} width="180" height="58" rx="10" fill={SURFACE} stroke={BORDER}/>
        <text x={W / 2} y={H - 66} textAnchor="middle" fontFamily={FONT_MONO} fontSize="11" fill={TEXT2}>orchestrator</text>
        <text x={W / 2} y={H - 50} textAnchor="middle" fontFamily={FONT_BODY} fontSize="10" fill={TEXT3}>control plane · no inference</text>
      </g>
      <text x={W / 2 - 200} y={H - 60} textAnchor="middle" fontFamily={FONT_MONO} fontSize="10" fill={LOCAL} letterSpacing="0.08em">local fallback</text>
      <line x1={W / 2 - 145} y1={H - 60} x2={W / 2 - 90} y2={H - 60} stroke={LOCAL} strokeWidth="1.2" strokeDasharray="4 3"/>
      <text x={W / 2 + 200} y={H - 60} textAnchor="middle" fontFamily={FONT_MONO} fontSize="10" fill={GOLD} letterSpacing="0.08em">audit log</text>
      <line x1={W / 2 + 90} y1={H - 60} x2={W / 2 + 145} y2={H - 60} stroke={GOLD} strokeWidth="1.2" strokeDasharray="4 3"/>
    </svg>
  );
}

function TimelineSVG() {
  const points = [
    { y: "2023", label: "Small models still toys", color: TEXT3 },
    { y: "2024", label: "0.6B–4B models match yesterday's cloud", color: TEXT2 },
    { y: "2025", label: "P2P transport matures (hyperswarm/DHT)", color: CYAN },
    { y: "2025", label: "Privacy demand + offline need rises", color: GOLD },
    { y: "2026", label: "QVAC SDK · the mesh", color: ACCENT_BRIGHT },
  ];
  return (
    <svg width="900" height="180" viewBox="0 0 900 200" style={{ display: "block", maxWidth: "100%", height: "auto" }}>
      <line x1="60" y1="100" x2="840" y2="100" stroke={BORDER} strokeWidth="1.5"/>
      {points.map((p, i) => {
        const x = 60 + i * 195;
        return (
          <g key={`${p.y}-${i}`}>
            <circle cx={x} cy="100" r={i === 4 ? 10 : 6} fill={p.color}/>
            {i === 4 && <circle cx={x} cy="100" r="18" fill={p.color} fillOpacity="0.2"/>}
            <text x={x} y="80" textAnchor="middle" fontFamily={FONT_MONO} fontSize="13" fill={p.color} fontWeight="500">{p.y}</text>
            <text x={x} y="135" textAnchor="middle" fontFamily={FONT_BODY} fontSize="13" fill={i === 4 ? "#F4F4F0" : TEXT2}>{p.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

function MarketSVG() {
  const bars = [
    { label: "On-device AI inference (SAM)", value: 12.4, color: ACCENT_BRIGHT },
    { label: "Edge AI software market (TAM)", value: 60.0, color: TEXT2 },
    { label: "Capable consumer devices worldwide", value: 6000, color: TEXT3 },
  ];
  const max = Math.max(...bars.map(b => Math.log10(b.value * 100)));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
      {bars.map(b => {
        const pct = Math.log10(b.value * 100) / max * 100;
        const unit = b.value >= 1000 ? `${b.value / 1000}B units` : `$${b.value}B`;
        return (
          <div key={b.label}>
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
              <span style={{ fontFamily: FONT_BODY, fontSize: 14, color: "#F4F4F0" }}>{b.label}</span>
              <span style={{ fontFamily: FONT_MONO, fontSize: 14, color: b.color, fontWeight: 500 }}>{unit}</span>
            </div>
            <div style={{ height: 12, background: SURFACE_2, borderRadius: 6, overflow: "hidden" }}>
              <div style={{ height: "100%", width: `${pct}%`, background: b.color, borderRadius: 6, transition: "width 800ms ease" }}/>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CompareTable() {
  const rows: string[][] = [
    ["Runs inference on-device", "Yes — local-first", "No — hosted only", "No — hosted only", "Partial — single model"],
    ["Data leaves the device", "No (local path)", "Yes — every call", "Yes — every call", "No"],
    ["Scales across devices", "Yes — P2P delegation", "Cloud autoscale", "Cloud autoscale", "No"],
    ["Works offline", "Yes — local fallback", "No", "No", "Yes"],
    ["Cost model", "Free — your hardware", "Per token", "Per token", "Free"],
  ];
  return (
    <div style={{ width: "100%", borderRadius: 14, overflow: "hidden", border: `1px solid ${BORDER}` }}>
      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1.3fr 1fr 1fr 1fr", background: SURFACE_2, padding: "16px 20px", gap: 16 }}>
        <span/>
        <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 15, color: ACCENT_BRIGHT }}>QVAC Mesh</span>
        <span style={{ fontFamily: FONT_BODY, fontSize: 14, color: TEXT2 }}>OpenAI API</span>
        <span style={{ fontFamily: FONT_BODY, fontSize: 14, color: TEXT2 }}>Bedrock</span>
        <span style={{ fontFamily: FONT_BODY, fontSize: 14, color: TEXT2 }}>Ollama (solo)</span>
      </div>
      {rows.map((r, i) => (
        <div key={i} style={{ display: "grid", gridTemplateColumns: "1.4fr 1.3fr 1fr 1fr 1fr", padding: "14px 20px", gap: 16, borderTop: `1px solid ${BORDER}`, alignItems: "center" }}>
          <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: TEXT3, textTransform: "uppercase", letterSpacing: "0.06em" }}>{r[0]}</span>
          <span style={{ fontFamily: FONT_BODY, fontSize: 14, color: "#F4F4F0", fontWeight: 500 }}>{r[1]}</span>
          <span style={{ fontFamily: FONT_BODY, fontSize: 13, color: TEXT2 }}>{r[2]}</span>
          <span style={{ fontFamily: FONT_BODY, fontSize: 13, color: TEXT2 }}>{r[3]}</span>
          <span style={{ fontFamily: FONT_BODY, fontSize: 13, color: TEXT2 }}>{r[4]}</span>
        </div>
      ))}
    </div>
  );
}

function Roadmap() {
  const items = [
    { q: "Now", t: "Local + delegate + audit", d: "Local LLM, P2P delegated inference with automatic fallback, structured audit log — shipped.", state: "now" },
    { q: "Next", t: "Multimodal everywhere", d: "RAG retrieval and vision delegated across the mesh, not just text.", state: "next" },
    { q: "Soon", t: "N-device coalitions", d: "Route a job to the best of many peers by RAM, modality, and latency.", state: "next" },
    { q: "Later", t: "On-device personalization", d: "Private fine-tunes and memory that never leave the device.", state: "future" },
  ];
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 20 }}>
      {items.map(it => (
        <div key={it.q} style={{
          background: it.state === "now" ? `linear-gradient(180deg, ${ACCENT_DEEP}22, transparent)` : SURFACE,
          border: `1px solid ${it.state === "now" ? ACCENT_DEEP : BORDER}`,
          borderRadius: 14, padding: 18, position: "relative",
        }}>
          {it.state === "now" && <Pill color={ACCENT_BRIGHT} bg={`${ACCENT_DEEP}33`}>shipping</Pill>}
          <div style={{ fontFamily: FONT_MONO, fontSize: 12, color: it.state === "now" ? ACCENT_BRIGHT : TEXT3, marginTop: it.state === "now" ? 12 : 0 }}>{it.q}</div>
          <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 20, color: "#F4F4F0", marginTop: 10, letterSpacing: "-0.01em" }}>{it.t}</div>
          <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: TEXT2, marginTop: 8, lineHeight: 1.5 }}>{it.d}</div>
        </div>
      ))}
    </div>
  );
}

// Live demo: token stream + real metrics + audit — mirrors the running worker.
function StreamDemo() {
  const t = useTick(50);
  const tokens = Math.min(Math.floor(t * 150), 354);
  const ttft = 235;
  const tps = 150;
  return (
    <div style={{ width: "100%", maxWidth: 500, background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 16, padding: 20 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 18 }}>
        <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: TEXT3, textTransform: "uppercase", letterSpacing: "0.1em" }}>Live · worker :7000</span>
        <Pill color={LOCAL} bg="rgba(52,211,153,0.1)">routed local</Pill>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 16 }}>
        <div>
          <div style={{ fontFamily: FONT_BODY, fontSize: 12, color: TEXT3 }}>tokens generated · on-device</div>
          <div style={{ fontFamily: FONT_MONO, fontSize: 34, color: "#F4F4F0", fontWeight: 500, marginTop: 6, fontVariantNumeric: "tabular-nums" }}>{tokens}</div>
        </div>
        <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: LOCAL, marginBottom: 10 }}>{tps} tok/s</div>
      </div>
      <div style={{ height: 1, background: BORDER, margin: "12px 0" }}/>
      {[
        { k: "model", v: "Qwen3-0.6B-Q4 · gpu" },
        { k: "ttft", v: `${ttft} ms` },
        { k: "engine", v: "llamacpp-completion" },
      ].map(r => (
        <div key={r.k} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "8px 0" }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 12, color: TEXT3, textTransform: "uppercase", letterSpacing: "0.06em" }}>{r.k}</div>
          <div style={{ fontFamily: FONT_MONO, fontSize: 14, color: "#F4F4F0" }}>{r.v}</div>
        </div>
      ))}
      <div style={{ marginTop: 12, padding: "10px 12px", background: BG, border: `1px solid ${BORDER}`, borderRadius: 8, fontFamily: FONT_MONO, fontSize: 11, color: TEXT2 }}>
        <span style={{ color: GOLD }}>audit</span> {"{"} kind: inference, target: <span style={{ color: LOCAL }}>local</span>, ttftMs: {ttft}, tokensPerSec: {tps} {"}"}
      </div>
    </div>
  );
}

function SequenceDiagram() {
  const lanes = ["Device", "Router", "Local engine", "Peer provider", "Audit"];
  const steps = [
    { from: 0, to: 1, label: "POST /generate (prompt, modality)", color: ACCENT },
    { from: 1, to: 1, label: "route by size · modality · RAM", color: ACCENT_BRIGHT },
    { from: 1, to: 2, label: "fits locally → run on-device", color: LOCAL },
    { from: 1, to: 3, label: "bigger job → delegate over P2P", color: CYAN },
    { from: 3, to: 0, label: "tokens stream back · SSE", color: GOLD },
    { from: 3, to: 2, label: "peer down → fallbackToLocal", color: LOCAL },
    { from: 2, to: 0, label: "tokens stream back · SSE", color: GOLD },
    { from: 2, to: 4, label: "record: target · ttft · tok/s", color: GOLD },
    { from: 1, to: 0, label: "done · full text", color: ACCENT },
  ];
  const W = 1080, laneY = 60, stepH = 36;
  const laneX = (i: number) => 100 + i * ((W - 200) / (lanes.length - 1));
  return (
    <svg width={W} height={laneY + steps.length * stepH + 30} viewBox={`0 0 ${W} ${laneY + steps.length * stepH + 30}`} style={{ display: "block", maxWidth: "100%", height: "auto" }}>
      {lanes.map((l, i) => (
        <g key={l}>
          <line x1={laneX(i)} y1={laneY} x2={laneX(i)} y2={laneY + steps.length * stepH + 20} stroke={BORDER} strokeDasharray="2 4"/>
          <rect x={laneX(i) - 70} y={laneY - 44} width="140" height="32" rx="8" fill={SURFACE_2} stroke={BORDER}/>
          <text x={laneX(i)} y={laneY - 23} textAnchor="middle" fontFamily={FONT_MONO} fontSize="12" fill="#F4F4F0">{l}</text>
        </g>
      ))}
      {steps.map((s, i) => {
        const y = laneY + 30 + i * stepH;
        const x1 = laneX(s.from), x2 = laneX(s.to);
        if (s.from === s.to) {
          return (
            <g key={i}>
              <rect x={x1 - 6} y={y - 10} width="12" height="12" rx="3" fill="none" stroke={s.color}/>
              <text x={x1 + 16} y={y} textAnchor="start" fontFamily={FONT_MONO} fontSize="11" fill={s.color}>{s.label}</text>
            </g>
          );
        }
        const dir = x2 > x1 ? 1 : -1;
        return (
          <g key={i}>
            <line x1={x1} y1={y} x2={x2 - dir * 8} y2={y} stroke={s.color} strokeWidth="1.5"/>
            <polygon points={`${x2 - dir * 8},${y - 4} ${x2},${y} ${x2 - dir * 8},${y + 4}`} fill={s.color}/>
            <text x={(x1 + x2) / 2} y={y - 8} textAnchor="middle" fontFamily={FONT_MONO} fontSize="11" fill={s.color}>{s.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

type Slide = { id: string; label: string | null; content: React.ReactNode };

const SLIDES: Slide[] = [
  {
    id: "title",
    label: null,
    content: (
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 48, alignItems: "center" }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 32 }}>
            <svg width="40" height="40" viewBox="0 0 40 40">
              <polygon points="11.6,8 22.6,8 28.4,20 22.6,32 11.6,32 5.8,20" fill={ACCENT_BRIGHT}/>
              <polygon points="20.6,8 31.6,8 37.4,20 31.6,32 20.6,32 14.8,20" fill="#F4F4F0" fillOpacity="0.92"/>
            </svg>
            <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 22, color: "#F4F4F0", letterSpacing: "-0.01em" }}>QVAC Mesh</span>
          </div>
          <h1 className="pitch-h1" style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 68, color: "#F4F4F0", letterSpacing: "-0.04em", lineHeight: 0.98, margin: "0 0 22px" }}>
            Many devices.<br/>One private AI.
          </h1>
          <p style={{ fontFamily: FONT_BODY, fontSize: 17, color: TEXT2, lineHeight: 1.45, margin: "0 0 28px", maxWidth: 520 }}>
            Production AI doesn&apos;t have to live in the cloud. Every device runs the model locally through the QVAC SDK — and delegates to a peer over P2P only when one can answer faster, with automatic local fallback.
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Pill>On-device inference</Pill>
            <Pill color={CYAN} bg="rgba(34,211,238,0.1)">P2P delegation</Pill>
            <Pill color={LOCAL} bg="rgba(52,211,153,0.1)">Private by default</Pill>
          </div>
          <div style={{ marginTop: 48, fontFamily: FONT_MONO, fontSize: 11, color: TEXT3, letterSpacing: "0.1em" }}>QVAC HACKATHON · GENERAL-PURPOSE DEVICES</div>
        </div>
        <div style={{ position: "relative" }}>
          <AtlasSVG/>
        </div>
      </div>
    ),
  },
  {
    id: "problem",
    label: "Problem",
    content: (
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 48, alignItems: "center" }}>
        <div>
          <h2 className="pitch-h2-lg" style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 64, color: "#F4F4F0", letterSpacing: "-0.03em", lineHeight: 1.05, margin: "0 0 28px" }}>
            Your AI lives in<br/>someone else&apos;s cloud.
          </h2>
          <p style={{ fontFamily: FONT_BODY, fontSize: 18, color: TEXT2, lineHeight: 1.55, marginBottom: 32 }}>
            Every cloud AI call ships your prompts and your data off your device to a vendor&apos;s servers. You pay per token, you depend on their uptime, and you get nothing when you&apos;re offline. Meanwhile billions of capable phones, laptops, and edge boxes sit idle — each able to run real models locally.
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
            {([
              ["100%", "of cloud calls send your data off-device"],
              ["0", "inference when the network drops"],
              ["$/tok", "metered, forever, per request"],
              ["~6B", "capable devices that could run AI locally"],
            ] as const).map(([v, l]) => (
              <div key={l} style={{ borderLeft: `2px solid ${RED}`, paddingLeft: 14 }}>
                <div style={{ fontFamily: FONT_DISPLAY, fontSize: 28, fontWeight: 600, color: RED, letterSpacing: "-0.02em" }}>{v}</div>
                <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: TEXT2, marginTop: 4 }}>{l}</div>
              </div>
            ))}
          </div>
        </div>
        <div style={{ display: "flex", justifyContent: "center" }}><ProblemSVG/></div>
      </div>
    ),
  },
  {
    id: "solution",
    label: "Solution",
    content: (
      <div style={{ maxWidth: 1280 }}>
        <h2 className="pitch-h2-lg" style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 64, color: "#F4F4F0", letterSpacing: "-0.03em", lineHeight: 1.05, margin: "0 0 24px", maxWidth: 1100 }}>
          Run it local. Delegate smart. Stay private.
        </h2>
        <p style={{ fontFamily: FONT_BODY, fontSize: 16, color: TEXT2, lineHeight: 1.45, marginBottom: 28, maxWidth: 900 }}>
          QVAC Mesh runs every request on-device first, through the QVAC SDK. A per-request router weighs job size, modality, and device RAM — and when a peer can serve a bigger or faster model, it delegates over QVAC&apos;s P2P delegated inference. If that peer isn&apos;t reachable, it falls back to local automatically. No cloud AI. No blockchain.
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 20 }}>
          {[
            { n: "01", t: "Local-first inference", d: "Every device serves the model itself through @qvac/sdk — LLM completion, RAG, and vision, all on-device.", c: LOCAL },
            { n: "02", t: "P2P delegation + fallback", d: "Bigger jobs delegate to a peer provider over hyperswarm/hyperdht. If the peer is down, it runs locally instead.", c: CYAN },
            { n: "03", t: "Private and audited", d: "On the local path, nothing leaves the device. Every run lands in a structured JSON audit log — target, TTFT, tokens/sec.", c: GOLD },
          ].map(s => (
            <div key={s.n} style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 16, padding: 22, borderTop: `3px solid ${s.c}` }}>
              <div style={{ fontFamily: FONT_MONO, fontSize: 13, color: s.c, fontWeight: 500, letterSpacing: "0.04em" }}>{s.n}</div>
              <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 24, color: "#F4F4F0", marginTop: 14, letterSpacing: "-0.01em" }}>{s.t}</div>
              <div style={{ fontFamily: FONT_BODY, fontSize: 15, color: TEXT2, marginTop: 14, lineHeight: 1.55 }}>{s.d}</div>
            </div>
          ))}
        </div>
      </div>
    ),
  },
  {
    id: "arch",
    label: "Architecture",
    content: (
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 48, alignItems: "center" }}>
        <div>
          <h2 className="pitch-h2-lg" style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 56, color: "#F4F4F0", letterSpacing: "-0.03em", lineHeight: 1.05, margin: "0 0 24px" }}>
            Local first.<br/>Delegate when it helps.
          </h2>
          <p style={{ fontFamily: FONT_BODY, fontSize: 17, color: TEXT2, lineHeight: 1.55, marginBottom: 32 }}>
            The router decides per request: serve on-device, or delegate to a peer provider over QVAC P2P. The orchestrator is control-plane only — it never runs inference. Every result is written to an audit log.
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ padding: "14px 16px", background: `${LOCAL}14`, border: `1px solid ${LOCAL}33`, borderRadius: 10 }}>
              <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: LOCAL, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 6 }}>consumer device · local</div>
              <div style={{ fontFamily: FONT_BODY, fontSize: 14, color: "#F4F4F0" }}>Runs SMALL_LLM on-device. Router keeps the job local when it fits.</div>
            </div>
            <div style={{ padding: "14px 16px", background: `${CYAN}14`, border: `1px solid ${CYAN}33`, borderRadius: 10 }}>
              <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: CYAN, letterSpacing: "0.1em", textTransform: "uppercase", marginBottom: 6 }}>peer provider · delegate</div>
              <div style={{ fontFamily: FONT_BODY, fontSize: 14, color: "#F4F4F0" }}>Serves BIG_LLM over P2P via startQVACProvider. Consumer delegates, with fallbackToLocal.</div>
            </div>
            <div style={{ padding: "10px 14px", display: "flex", gap: 10, fontFamily: FONT_MONO, fontSize: 11, color: TEXT3 }}>
              <span style={{ color: LOCAL }}>local</span> first ·
              <span style={{ color: CYAN }}>delegate</span> if faster ·
              <span style={{ color: GOLD }}>audit</span> always
            </div>
          </div>
        </div>
        <div><ArchitectureSVG/></div>
      </div>
    ),
  },
  {
    id: "sequence",
    label: "Request lifecycle",
    content: (
      <div>
        <h2 className="pitch-h2" style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 48, color: "#F4F4F0", letterSpacing: "-0.03em", lineHeight: 1.1, margin: "0 0 12px" }}>
          One request, end to end.
        </h2>
        <p style={{ fontFamily: FONT_BODY, fontSize: 17, color: TEXT2, marginBottom: 36, maxWidth: 760 }}>
          The router decides local or delegate from job size, modality, and device RAM. Tokens stream back over SSE either way — and if a peer goes dark mid-flight, it falls back to local. Every run is recorded.
        </p>
        <div style={{ background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 18, padding: 32 }}>
          <SequenceDiagram/>
        </div>
      </div>
    ),
  },
  {
    id: "cap-delegation",
    label: "How it works · Delegation",
    content: (
      <div>
        <SectionHeader name="P2P delegated inference" eyebrow="Built on the QVAC SDK" color={CYAN}/>
        <h2 className="pitch-h2-lg" style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 56, color: "#F4F4F0", letterSpacing: "-0.03em", lineHeight: 1.05, margin: "0 0 16px" }}>
          Delegate to a peer —<br/>with a safety net.
        </h2>
        <p style={{ fontFamily: FONT_BODY, fontSize: 16, color: TEXT2, lineHeight: 1.55, marginBottom: 28, maxWidth: 880 }}>
          A provider serves its model to the mesh with startQVACProvider. A consumer loads it by public key and runs completion over QVAC&apos;s P2P delegated inference — key-addressed over hyperswarm/hyperdht, no topic or pubsub. fallbackToLocal means a missing peer never means a failed request.
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 18 }}>
          <InnovCard color={CYAN}>
            <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 18, color: "#F4F4F0", letterSpacing: "-0.01em" }}>Key-addressed mesh</div>
            <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: TEXT2, lineHeight: 1.55 }}>
              Consumers reach a provider by its public key over hyperswarm/hyperdht — direct, no broker, no pubsub topic.
            </div>
            <div style={{ marginTop: "auto", paddingTop: 8 }}>
              <Pill color={CYAN} bg="rgba(34,211,238,0.12)">hyperdht</Pill>
            </div>
          </InnovCard>
          <InnovCard color={LOCAL}>
            <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 18, color: "#F4F4F0", letterSpacing: "-0.01em" }}>Automatic fallback</div>
            <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: TEXT2, lineHeight: 1.55 }}>
              If the provider is unreachable, the consumer completes the job on-device. The request always resolves.
            </div>
            <div style={{ marginTop: "auto", paddingTop: 8 }}>
              <Pill color={LOCAL} bg="rgba(52,211,153,0.12)">fallbackToLocal</Pill>
            </div>
          </InnovCard>
          <InnovCard color={ACCENT_BRIGHT}>
            <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 18, color: "#F4F4F0", letterSpacing: "-0.01em" }}>Size-aware routing</div>
            <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: TEXT2, lineHeight: 1.55 }}>
              A pure router weighs job size, modality, and device RAM to pick local vs delegate — testable, no I/O.
            </div>
            <div style={{ marginTop: "auto", paddingTop: 8 }}>
              <Pill color={ACCENT_BRIGHT} bg={`${ACCENT_DEEP}33`}>router.ts</Pill>
            </div>
          </InnovCard>
        </div>
      </div>
    ),
  },
  {
    id: "cap-multimodal",
    label: "How it works · Multimodal",
    content: (
      <div>
        <SectionHeader name="Local LLM · RAG · Vision" eyebrow="Built on the QVAC SDK" color={ACCENT_BRIGHT}/>
        <h2 className="pitch-h2-lg" style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 56, color: "#F4F4F0", letterSpacing: "-0.03em", lineHeight: 1.05, margin: "0 0 16px" }}>
          Not just text.<br/>RAG and vision, all local.
        </h2>
        <p style={{ fontFamily: FONT_BODY, fontSize: 16, color: TEXT2, lineHeight: 1.55, marginBottom: 28, maxWidth: 880 }}>
          Three QVAC engines, all running through @qvac/sdk: local LLM completion, RAG retrieval over an on-device corpus, and multimodal vision. The same router and delegation path apply to every modality.
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 18 }}>
          <InnovCard color={ACCENT_BRIGHT}>
            <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 18, color: "#F4F4F0", letterSpacing: "-0.01em" }}>LLM completion</div>
            <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: TEXT2, lineHeight: 1.55 }}>
              Streamed token generation on-device via the QVAC llamacpp engine — TTFT and tokens/sec measured per run.
            </div>
            <div style={{ marginTop: "auto", paddingTop: 8 }}><Pill>qvac-llm</Pill></div>
          </InnovCard>
          <InnovCard color={LOCAL}>
            <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 18, color: "#F4F4F0", letterSpacing: "-0.01em" }}>RAG retrieval</div>
            <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: TEXT2, lineHeight: 1.55 }}>
              Embeds a local corpus and retrieves context to ground answers — the documents never leave the device.
            </div>
            <div style={{ marginTop: "auto", paddingTop: 8 }}><Pill color={LOCAL} bg="rgba(52,211,153,0.12)">qvac-rag</Pill></div>
          </InnovCard>
          <InnovCard color={CYAN}>
            <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 18, color: "#F4F4F0", letterSpacing: "-0.01em" }}>Vision</div>
            <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: TEXT2, lineHeight: 1.55 }}>
              Multimodal image understanding through a local Gemma vision model — delegated to a provider when needed.
            </div>
            <div style={{ marginTop: "auto", paddingTop: 8 }}><Pill color={CYAN} bg="rgba(34,211,238,0.12)">qvac-vision</Pill></div>
          </InnovCard>
        </div>
      </div>
    ),
  },
  {
    id: "cap-privacy",
    label: "How it works · Privacy",
    content: (
      <div>
        <SectionHeader name="Private + observable" eyebrow="Built on the QVAC SDK" color={GOLD}/>
        <h2 className="pitch-h2-lg" style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 56, color: "#F4F4F0", letterSpacing: "-0.03em", lineHeight: 1.05, margin: "0 0 16px" }}>
          Private by default.<br/>Fully observable.
        </h2>
        <p style={{ fontFamily: FONT_BODY, fontSize: 16, color: TEXT2, lineHeight: 1.55, marginBottom: 28, maxWidth: 880 }}>
          On the local path, your prompt and data never leave the machine. Every inference — local or delegated — is written to a structured JSON-Lines audit log: the routing decision, prompt size, token count, time-to-first-token, and throughput. Trust, but verify.
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 18 }}>
          <InnovCard color={GOLD}>
            <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 18, color: "#F4F4F0", letterSpacing: "-0.01em" }}>Structured audit</div>
            <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: TEXT2, lineHeight: 1.55 }}>
              model_load and inference records in worker.jsonl — every run accountable, replayable, inspectable.
            </div>
            <div style={{ marginTop: "auto", paddingTop: 8 }}>
              <RepoBadge label="QVAC-Hackathon" status="live" color={GOLD} href="https://github.com/freedanjeremiah/QVAC-Hackathon"/>
            </div>
          </InnovCard>
          <InnovCard color={LOCAL}>
            <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 18, color: "#F4F4F0", letterSpacing: "-0.01em" }}>No data egress</div>
            <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: TEXT2, lineHeight: 1.55 }}>
              The local path contacts no external service. Your data stays on the device that owns it.
            </div>
            <div style={{ marginTop: "auto", paddingTop: 8 }}><Pill color={LOCAL} bg="rgba(52,211,153,0.12)">no cloud</Pill></div>
          </InnovCard>
          <InnovCard color={ACCENT_BRIGHT}>
            <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 18, color: "#F4F4F0", letterSpacing: "-0.01em" }}>Live dashboard</div>
            <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: TEXT2, lineHeight: 1.55 }}>
              A control-plane dashboard shows the device mesh, live routing decisions, per-device TTFT/tokens-per-sec, and the audit feed.
            </div>
            <div style={{ marginTop: "auto", paddingTop: 8 }}><Pill color={ACCENT_BRIGHT} bg={`${ACCENT_DEEP}33`}>observable</Pill></div>
          </InnovCard>
        </div>
      </div>
    ),
  },
  {
    id: "demo",
    label: "Live · running locally",
    content: (
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 48, alignItems: "center" }}>
        <div>
          <h2 className="pitch-h2-lg" style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 56, color: "#F4F4F0", letterSpacing: "-0.03em", lineHeight: 1.05, margin: "0 0 28px" }}>
            Real inference,<br/>real metrics.
          </h2>
          <p style={{ fontFamily: FONT_BODY, fontSize: 17, color: TEXT2, lineHeight: 1.55, marginBottom: 24, maxWidth: 520 }}>
            Running now on a single device: Qwen3-0.6B through the QVAC engine on GPU. Tokens stream back over SSE, the router keeps it local, and every run lands in the audit log — time-to-first-token around 235&nbsp;ms, ~150 tokens a second.
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, fontFamily: FONT_BODY, fontSize: 15, color: "#F4F4F0" }}>
            {[
              "Router picks local — small job fits on-device",
              "QVAC llamacpp engine streams tokens over SSE",
              "Same path delegates to a peer for bigger jobs",
              "Audit log records target · TTFT · tokens/sec",
            ].map((s, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ width: 18, height: 18, borderRadius: 9, background: ACCENT_DEEP, color: "#F4F4F0", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontFamily: FONT_MONO }}>{i + 1}</span>
                {s}
              </div>
            ))}
          </div>
        </div>
        <div><StreamDemo/></div>
      </div>
    ),
  },
  {
    id: "why-now",
    label: "Why now",
    content: (
      <div>
        <h2 className="pitch-h2-lg" style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 64, color: "#F4F4F0", letterSpacing: "-0.03em", lineHeight: 1.05, margin: "0 0 28px", maxWidth: 1100 }}>
          Small models got good.<br/>The mesh makes them enough.
        </h2>
        <p style={{ fontFamily: FONT_BODY, fontSize: 17, color: TEXT2, lineHeight: 1.5, marginBottom: 36, maxWidth: 920 }}>
          A sub-1B model in 2024 does what needed the cloud a year earlier. P2P transport is mature, privacy demand is rising, and the QVAC SDK puts real on-device AI — text, RAG, and vision — in one place. The pieces only just lined up.
        </p>
        <TimelineSVG/>
        <div style={{ marginTop: 28, display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 20, maxWidth: 1100 }}>
          {[
            { t: "On-device models hit usable quality", d: "Quantized 0.6B–4B models run on phones and laptops and answer real questions." },
            { t: "P2P transport is ready", d: "hyperswarm / hyperdht make direct, key-addressed device-to-device links routine." },
            { t: "Privacy is non-negotiable", d: "Users and regulators want data to stay on the device — the cloud default no longer fits." },
          ].map(c => (
            <div key={c.t}>
              <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 18, color: "#F4F4F0", marginBottom: 8 }}>{c.t}</div>
              <div style={{ fontFamily: FONT_BODY, fontSize: 14, color: TEXT2, lineHeight: 1.5 }}>{c.d}</div>
            </div>
          ))}
        </div>
      </div>
    ),
  },
  {
    id: "market",
    label: "Market",
    content: (
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 48, alignItems: "center" }}>
        <div>
          <h2 className="pitch-h2-lg" style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 64, color: "#F4F4F0", letterSpacing: "-0.03em", lineHeight: 1.05, margin: "0 0 28px" }}>
            Billions of devices,<br/>one private AI.
          </h2>
          <p style={{ fontFamily: FONT_BODY, fontSize: 18, color: TEXT2, lineHeight: 1.55, marginBottom: 24 }}>
            The cloud rents you inference one token at a time. QVAC turns the devices you already own into the inference layer — and lets them cooperate when one isn&apos;t enough. The opportunity is every device not currently running private AI.
          </p>
          <div style={{ marginTop: 32 }}>
            <Stat value="$12.4B" label="on-device AI inference, 2027" sub="Edge AI moving off the cloud and onto the device" color={ACCENT_BRIGHT}/>
          </div>
        </div>
        <div><MarketSVG/></div>
      </div>
    ),
  },
  {
    id: "competition",
    label: "Competition",
    content: (
      <div>
        <h2 className="pitch-h2-lg" style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 56, color: "#F4F4F0", letterSpacing: "-0.03em", lineHeight: 1.05, margin: "0 0 16px" }}>
          Local-first, and it scales.
        </h2>
        <p style={{ fontFamily: FONT_BODY, fontSize: 17, color: TEXT2, marginBottom: 36, maxWidth: 760 }}>
          Cloud APIs are private to no one and scale by your wallet. Solo local runtimes are private but stuck on one machine. QVAC is the only one that keeps data on-device and still scales — by letting devices delegate to each other.
        </p>
        <CompareTable/>
      </div>
    ),
  },
  {
    id: "roadmap",
    label: "Roadmap",
    content: (
      <div>
        <h2 className="pitch-h2-lg" style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 56, color: "#F4F4F0", letterSpacing: "-0.03em", lineHeight: 1.05, margin: "0 0 32px" }}>
          From one device to a private fleet.
        </h2>
        <Roadmap/>
      </div>
    ),
  },
  {
    id: "close",
    label: "Try it",
    content: (
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 48, alignItems: "center" }}>
        <div>
          <h2 className="pitch-h1" style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 80, color: "#F4F4F0", letterSpacing: "-0.04em", lineHeight: 1.0, margin: "0 0 28px" }}>
            Many devices.<br/>One private AI.
          </h2>
          <p style={{ fontFamily: FONT_BODY, fontSize: 19, color: TEXT2, lineHeight: 1.55, marginBottom: 32, maxWidth: 520 }}>
            Shipped for the QVAC Hackathon: local inference, P2P delegation with automatic fallback, RAG and vision, and a fully audited control plane — all through the QVAC SDK. No cloud. No blockchain.
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {([
              ["Local", "On-device LLM, RAG, and vision via @qvac/sdk", LOCAL],
              ["Delegate", "P2P delegated inference with fallbackToLocal", CYAN],
              ["Audit", "Structured JSON audit of every inference", GOLD],
            ] as const).map(([tag, what, c]) => (
              <div key={what} style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 22, color: c, width: 110, letterSpacing: "-0.01em" }}>{tag}</div>
                <div style={{ fontFamily: FONT_BODY, fontSize: 14, color: "#F4F4F0", flex: 1 }}>{what}</div>
              </div>
            ))}
          </div>
        </div>
        <div style={{ background: `linear-gradient(180deg, ${SURFACE}, ${BG})`, border: `1px solid ${BORDER}`, borderRadius: 18, padding: 28 }}>
          <Eyebrow>Project</Eyebrow>
          <div style={{ marginTop: 20, display: "flex", flexDirection: "column", gap: 18 }}>
            <div>
              <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: TEXT3 }}>Track</div>
              <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, color: "#F4F4F0", fontWeight: 600, marginTop: 4 }}>QVAC · General-purpose devices</div>
            </div>
            <div style={{ height: 1, background: BORDER }}/>
            <div>
              <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: TEXT3 }}>Live dashboard</div>
              <Link href="/dashboard" style={{ fontFamily: FONT_MONO, fontSize: 14, color: ACCENT_BRIGHT, textDecoration: "none", marginTop: 6, display: "inline-block" }}>open the mesh dashboard →</Link>
            </div>
            <div style={{ height: 1, background: BORDER }}/>
            <div>
              <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: TEXT3 }}>Source</div>
              <a href="https://github.com/freedanjeremiah/QVAC-Hackathon" target="_blank" rel="noopener noreferrer" style={{ fontFamily: FONT_MONO, fontSize: 13, color: TEXT2, marginTop: 6, display: "inline-block", textDecoration: "none" }}>github.com/freedanjeremiah/QVAC-Hackathon ↗</a>
            </div>
          </div>
          <Link href="/infer" style={{
            display: "block", textAlign: "center", marginTop: 32,
            padding: "16px 24px", background: ACCENT_BRIGHT, color: BG,
            fontFamily: FONT_BODY, fontWeight: 600, fontSize: 15,
            borderRadius: 10, textDecoration: "none",
          }}>Run a private inference →</Link>
        </div>
      </div>
    ),
  },
];

const PITCH_STYLES = `
  @keyframes pitch-pulse { 0%,100% { opacity:1; } 50% { opacity:0.4; } }
  @keyframes pitch-flow-dash { to { stroke-dashoffset: -60; } }
  .pitch-flow { animation: pitch-flow-dash 2s linear infinite; }
  @keyframes pitch-float-y { 0%,100% { transform: translateY(0);} 50% { transform: translateY(-8px);} }
  @keyframes pitch-fade-in { to { opacity: 1; } }
  .pitch-fade-in { animation: pitch-fade-in 700ms ease forwards; opacity: 0; }
  .pitch-fade-in.delay-1 { animation-delay: 100ms; }
  .pitch-scroller::-webkit-scrollbar { display: none; }
  .pitch-root ::selection { background: rgba(165,180,252,0.3); color:#fff; }
  .pitch-root .pitch-h1 { font-size: 56px !important; }
  .pitch-root .pitch-h2 { font-size: 38px !important; }
  .pitch-root .pitch-h2-lg { font-size: 44px !important; }
  .pitch-root .pitch-stat { font-size: 56px !important; }
  @media (max-height: 820px) {
    .pitch-root .pitch-h1 { font-size: 48px !important; }
    .pitch-root .pitch-h2 { font-size: 32px !important; }
    .pitch-root .pitch-h2-lg { font-size: 38px !important; }
    .pitch-root .pitch-stat { font-size: 48px !important; }
  }
  @media (max-height: 700px) {
    .pitch-root .pitch-h1 { font-size: 40px !important; }
    .pitch-root .pitch-h2 { font-size: 28px !important; }
    .pitch-root .pitch-h2-lg { font-size: 32px !important; }
    .pitch-root .pitch-stat { font-size: 40px !important; }
  }
`;

export default function PitchPage() {
  const [current, setCurrent] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isScrolling = useRef(false);

  const goTo = useCallback((idx: number) => {
    const el = containerRef.current?.children[idx] as HTMLElement | undefined;
    if (el) {
      isScrolling.current = true;
      el.scrollIntoView({ behavior: "smooth" });
      setCurrent(idx);
      setTimeout(() => { isScrolling.current = false; }, 800);
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowDown", "ArrowRight", " ", "PageDown"].includes(e.key)) { e.preventDefault(); goTo(Math.min(current + 1, SLIDES.length - 1)); }
      if (["ArrowUp", "ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); goTo(Math.max(current - 1, 0)); }
      if (e.key === "Home") { e.preventDefault(); goTo(0); }
      if (e.key === "End") { e.preventDefault(); goTo(SLIDES.length - 1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [current, goTo]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (isScrolling.current) return;
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            const idx = Array.from(container.children).indexOf(entry.target);
            if (idx !== -1) setCurrent(idx);
          }
        });
      },
      { threshold: 0.55, root: container }
    );
    Array.from(container.children).forEach(c => observer.observe(c));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="pitch-root" style={{ position: "relative", background: BG, color: "#F4F4F0", height: "100vh", overflow: "hidden" }}>
      <style>{PITCH_STYLES}</style>

      <div style={{ position: "fixed", top: 22, left: 32, zIndex: 60 }}>
        <Link href="/" style={{ display: "inline-flex", alignItems: "center", gap: 12, textDecoration: "none" }} aria-label="Home">
          <svg width="28" height="28" viewBox="0 0 40 40">
            <polygon points="11.6,8 22.6,8 28.4,20 22.6,32 11.6,32 5.8,20" fill={ACCENT_BRIGHT}/>
            <polygon points="20.6,8 31.6,8 37.4,20 31.6,32 20.6,32 14.8,20" fill="#F4F4F0" fillOpacity="0.92"/>
          </svg>
          <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: 18, color: "#F4F4F0", letterSpacing: "-0.01em" }}>
            QVAC Mesh
          </span>
        </Link>
      </div>

      <div style={{ position: "fixed", right: 24, top: "50%", transform: "translateY(-50%)", zIndex: 50, display: "flex", flexDirection: "column", gap: 10 }}>
        {SLIDES.map((s, i) => (
          <button key={s.id} onClick={() => goTo(i)} aria-label={s.id}
            style={{
              width: 6, height: current === i ? 22 : 6,
              padding: 0, border: "none",
              background: current === i ? ACCENT_BRIGHT : "rgba(255,255,255,0.18)",
              borderRadius: 999, cursor: "pointer",
              transition: "all 300ms ease",
            }}/>
        ))}
      </div>

      <div style={{ position: "fixed", bottom: 28, right: 32, zIndex: 50, fontFamily: FONT_MONO, fontSize: 11, color: TEXT3, letterSpacing: "0.1em", textAlign: "right" }}>
        <div>{String(current + 1).padStart(2, "0")} / {String(SLIDES.length).padStart(2, "0")}</div>
        {SLIDES[current]?.label && <div style={{ marginTop: 4, color: TEXT2 }}>{SLIDES[current].label}</div>}
      </div>

      {current === 0 && (
        <div style={{ position: "fixed", bottom: 28, left: "50%", transform: "translateX(-50%)", zIndex: 50, fontFamily: FONT_MONO, fontSize: 11, color: TEXT3, letterSpacing: "0.1em", display: "flex", alignItems: "center", gap: 8, animation: "pitch-float-y 2.4s ease-in-out infinite" }}>
          ↓ scroll · use arrow keys
        </div>
      )}

      <div ref={containerRef} className="pitch-scroller" style={{ height: "100vh", overflowY: "auto", scrollSnapType: "y mandatory", scrollbarWidth: "none" }}>
        {SLIDES.map((slide, i) => (
          <section key={slide.id}
            style={{ scrollSnapAlign: "start", minHeight: "100vh", height: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: "72px 48px 56px", position: "relative", overflow: "hidden" }}>
            <div style={{ width: "100%", maxWidth: 1280 }}>
              {slide.label && (
                <div style={{ marginBottom: 32 }} className={current === i ? "pitch-fade-in" : ""}>
                  <Eyebrow>{slide.label}</Eyebrow>
                </div>
              )}
              <div className={current === i ? "pitch-fade-in delay-1" : ""} style={{ opacity: current === i ? undefined : 0.4, transition: "opacity 400ms" }}>
                {slide.content}
              </div>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
