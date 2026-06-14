"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useT, FONT_DISPLAY, FONT_BODY, FONT_MONO } from "@/components/cp/theme";
import { Badge, Button, Card } from "@/components/cp/primitives";
import { Stat } from "@/components/cp/dashboard-bits";
import { useApiState } from "@/lib/use-api-state";
import { useBreakpoint } from "@/lib/use-breakpoint";
import type { AuditEvent, Node, Pool } from "@/lib/api";

function isInference(e: AuditEvent): boolean {
  return e.event === "inference" || e.event === "route" || !!e.target;
}

function tsLabel(ts?: string): string {
  if (!ts) return "—";
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleTimeString();
}

function TargetBadge({ target }: { target?: string | null }) {
  const isDelegate = target === "delegate";
  return <Badge kind={isDelegate ? "purple" : "primary"} label={isDelegate ? "delegate" : "local"}/>;
}

export default function DashOverview() {
  const T = useT();
  const isMobile = useBreakpoint();
  const router = useRouter();
  const { data, authed, loading, error } = useApiState({ pollMs: 5_000 });

  const pools = data?.pools ?? [];
  const nodes = data?.nodes ?? [];
  const events = React.useMemo(() => {
    const evs = data?.events ?? [];
    // Newest first.
    return [...evs].reverse();
  }, [data?.events]);

  const loadedPools = pools.filter((p) => p.loaded);
  const healthy = nodes.filter(
    (n) => n.status === "loaded" || n.status === "configured" || n.status === "registered",
  ).length;

  const routeEvents = React.useMemo(() => events.filter(isInference).slice(0, 12), [events]);

  // Per-device latest performance, keyed by pool name (the audit ring carries
  // metrics per pool/request, which maps to the entry/exit device pair).
  const perfByPool = React.useMemo(() => {
    const map = new Map<string, { ttft_ms?: number | null; tokens_per_sec?: number | null; ts?: string }>();
    for (const e of events) {
      if (!isInference(e) || !e.pool) continue;
      if (map.has(e.pool)) continue; // events are newest-first → first wins
      if (e.ttft_ms == null && e.tokens_per_sec == null) continue;
      map.set(e.pool, { ttft_ms: e.ttft_ms, tokens_per_sec: e.tokens_per_sec, ts: e.ts });
    }
    return map;
  }, [events]);

  if (!authed) {
    return (
      <Card padding={isMobile ? 28 : 48} style={{ maxWidth: 560, margin: isMobile ? "40px auto" : "120px auto", textAlign: "center" }}>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 600, color: T.text1 }}>
          Connect to view your mesh
        </div>
        <p style={{ fontFamily: FONT_BODY, fontSize: 14, color: T.text2, margin: "12px 0 24px" }}>
          You need an orchestrator API key to see live devices, routing decisions, and the audit log.
        </p>
        <Button kind="primary" onClick={() => router.push("/connect")}>Sign in →</Button>
      </Card>
    );
  }

  return (
    <div>
      <header style={{
        marginBottom: 24,
        display: "flex",
        flexDirection: isMobile ? "column" : "row",
        justifyContent: "space-between",
        alignItems: isMobile ? "flex-start" : "flex-end",
        gap: isMobile ? 14 : 0,
      }}>
        <div>
          <h1 style={{ fontFamily: FONT_DISPLAY, fontWeight: 600, fontSize: isMobile ? 24 : 32, color: T.text1, letterSpacing: "-0.02em", margin: 0 }}>
            Mesh overview
          </h1>
          <div style={{ fontFamily: FONT_BODY, fontSize: 14, color: T.text2, marginTop: 4 }}>
            {data?.user.username ?? ""} · {nodes.length} devices · {pools.length} pools
            {loading && <span style={{ marginLeft: 8, color: T.text3 }}>· refreshing…</span>}
            {error && <span style={{ marginLeft: 8, color: T.red }}>· {error}</span>}
          </div>
        </div>
        <Button kind="primary" onClick={() => router.push("/infer")}>+ New inference</Button>
      </header>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 12, marginBottom: 20 }}>
        <Stat label="Loaded pools"  value={String(loadedPools.length)}/>
        <Stat label="Healthy nodes" value={`${healthy} / ${nodes.length || 0}`}/>
        <Stat label="Routed reqs"   value={String(routeEvents.length)}/>
        <Stat label="Audit events"  value={String(events.length)}/>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1.32fr 1fr", gap: 20 }}>
        {/* Devices / mesh */}
        <Card padding={0} style={{ overflow: "hidden" }}>
          <div style={{ padding: "14px 18px", borderBottom: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontFamily: FONT_DISPLAY, fontSize: 13, fontWeight: 500, color: T.text2, textTransform: "uppercase", letterSpacing: "0.04em" }}>Devices &amp; pools</span>
            <Link href="/dashboard/nodes" style={{ fontFamily: FONT_BODY, fontSize: 12, color: T.primary, textDecoration: "none" }}>
              Manage →
            </Link>
          </div>
          {nodes.length === 0 && pools.length === 0 ? (
            <div style={{ padding: 20, fontFamily: FONT_BODY, fontSize: 13, color: T.text3 }}>
              No devices yet. Start a QVAC worker (it registers on its next heartbeat) and create a pool.
            </div>
          ) : (
            <>
              {nodes.map((n) => <DeviceRow key={`n-${n.node_id}`} node={n}/>)}
              {pools.map((p) => <PoolRow key={`p-${p.name}`} pool={p}/>)}
            </>
          )}
        </Card>

        {/* Routing feed */}
        <Card padding={0} style={{ overflow: "hidden" }}>
          <div style={{ padding: "14px 18px", borderBottom: `1px solid ${T.border}` }}>
            <span style={{ fontFamily: FONT_DISPLAY, fontSize: 13, fontWeight: 500, color: T.text2, textTransform: "uppercase", letterSpacing: "0.04em" }}>Routing feed</span>
          </div>
          <div style={{ maxHeight: 320, overflow: "auto" }}>
            {routeEvents.length === 0 ? (
              <div style={{ padding: 20, fontFamily: FONT_BODY, fontSize: 13, color: T.text3 }}>
                No routing decisions yet. Run an inference to watch local vs delegate routing here.
              </div>
            ) : routeEvents.map((e, i) => (
              <div key={e.request_id ?? i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 18px", borderBottom: `1px solid ${T.border}` }}>
                <TargetBadge target={e.target as string | null}/>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: FONT_BODY, fontSize: 13, color: T.text1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {e.pool ?? "—"}
                    {e.reason ? <span style={{ color: T.text3 }}> · {e.reason}</span> : null}
                  </div>
                  <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.text3 }}>
                    {(e.tokens_out ?? 0)} tok out · {e.ttft_ms != null ? `${e.ttft_ms} ms TTFT` : "—"}
                  </div>
                </div>
                <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.text3, flexShrink: 0 }}>{tsLabel(e.ts)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1.32fr", gap: 20, marginTop: 20 }}>
        {/* Performance */}
        <Card padding={0} style={{ overflow: "hidden" }}>
          <div style={{ padding: "14px 18px", borderBottom: `1px solid ${T.border}` }}>
            <span style={{ fontFamily: FONT_DISPLAY, fontSize: 13, fontWeight: 500, color: T.text2, textTransform: "uppercase", letterSpacing: "0.04em" }}>Performance</span>
          </div>
          {perfByPool.size === 0 ? (
            <div style={{ padding: 20, fontFamily: FONT_BODY, fontSize: 13, color: T.text3 }}>
              No metrics yet. TTFT and tokens/sec appear after the first inference.
            </div>
          ) : (
            <div>
              <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr", padding: "10px 18px", borderBottom: `1px solid ${T.border}`, background: T.surfaceWarm, fontFamily: FONT_MONO, fontSize: 10, color: T.text3, letterSpacing: "0.08em", textTransform: "uppercase" }}>
                <span>Pool</span>
                <span style={{ textAlign: "right" }}>TTFT</span>
                <span style={{ textAlign: "right" }}>tok/s</span>
              </div>
              {[...perfByPool.entries()].map(([pool, m]) => (
                <div key={pool} style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr", padding: "12px 18px", borderBottom: `1px solid ${T.border}`, alignItems: "center" }}>
                  <span style={{ fontFamily: FONT_MONO, fontSize: 13, color: T.text1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{pool}</span>
                  <span style={{ fontFamily: FONT_MONO, fontSize: 13, color: T.text2, textAlign: "right" }}>{m.ttft_ms != null ? `${m.ttft_ms} ms` : "—"}</span>
                  <span style={{ fontFamily: FONT_MONO, fontSize: 13, color: T.primary, textAlign: "right" }}>{m.tokens_per_sec != null ? m.tokens_per_sec.toFixed(1) : "—"}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* Audit log */}
        <Card padding={0} style={{ overflow: "hidden" }}>
          <div style={{ padding: "14px 18px", borderBottom: `1px solid ${T.border}`, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontFamily: FONT_DISPLAY, fontSize: 13, fontWeight: 500, color: T.text2, textTransform: "uppercase", letterSpacing: "0.04em" }}>Audit log</span>
            <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.text3 }}>{events.length} events · newest first</span>
          </div>
          <div style={{ maxHeight: 340, overflow: "auto" }}>
            {events.length === 0 ? (
              <div style={{ padding: 20, fontFamily: FONT_BODY, fontSize: 13, color: T.text3 }}>
                No audit events yet.
              </div>
            ) : events.map((e, i) => (
              <div key={e.request_id ? `${e.request_id}-${i}` : i} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 18px", borderBottom: `1px solid ${T.border}`, fontFamily: FONT_MONO, fontSize: 12 }}>
                <span style={{ color: e.target === "delegate" ? T.purple : T.primary, width: 78, flexShrink: 0 }}>{e.event}</span>
                <span style={{ color: T.text2, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {e.pool ?? "—"}{e.target ? ` · ${e.target}` : ""}{e.tokens_out != null ? ` · ${e.tokens_out} tok` : ""}{e.tokens_per_sec != null ? ` · ${e.tokens_per_sec} t/s` : ""}
                </span>
                <span style={{ color: T.text3, flexShrink: 0 }}>{tsLabel(e.ts)}</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function DeviceRow({ node }: { node: Node }) {
  const T = useT();
  const kind = node.status === "loaded" ? "primary" : node.status === "unhealthy" ? "red" : "amber";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 18px", borderTop: `1px solid ${T.border}` }}>
      <span style={{ width: 8, height: 8, borderRadius: 4, background: node.status === "unhealthy" ? T.red : T.primary, flexShrink: 0 }}/>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 14, fontWeight: 600, color: T.text1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{node.node_id}</div>
        <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.text3 }}>
          device · {node.role ?? "—"} · pool {node.pool_name ?? "—"}{node.model ? ` · ${node.model}` : ""}
        </div>
      </div>
      <Badge kind={kind} label={node.status}/>
    </div>
  );
}

function PoolRow({ pool }: { pool: Pool }) {
  const T = useT();
  const kind = pool.loaded ? "primary" : pool.initialized ? "purple" : "offline";
  const label = pool.loaded ? "loaded" : pool.initialized ? "initialized" : "staged";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "14px 18px", borderTop: `1px solid ${T.border}` }}>
      <span style={{ width: 8, height: 8, borderRadius: 2, background: T.purple, flexShrink: 0 }}/>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 14, fontWeight: 600, color: T.text1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{pool.name}</div>
        <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.text3 }}>
          pool · {pool.model ?? "no model"} · {pool.node_ids.length} node{pool.node_ids.length !== 1 ? "s" : ""}
        </div>
      </div>
      <Badge kind={kind} label={label}/>
    </div>
  );
}
