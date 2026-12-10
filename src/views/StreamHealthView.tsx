import { useEffect, useState } from "react";
import { RefreshCw, RotateCcw, Share2 } from "lucide-react";
import { useApp } from "../state/store";
import { isOwner } from "../lib/owner";
import {
  getInstanceHealth,
  clearInstanceHealth,
  checkAllHosts,
  getResolveDiagnosticHistory,
} from "../lib/streams";
import { installedVersion } from "../lib/updates";
import { networkLabel } from "../lib/network";

function statusOf(h: any): "down" | "slow" | "healthy" | "untested" {
  const cooldown = h.cooldownUntil > Date.now();
  const searchOk = h.search?.ok;
  const streamsOk = h.streams?.ok;
  if (searchOk === null && streamsOk === null && !cooldown) return "untested";
  if (cooldown || searchOk === false || streamsOk === false) return "down";
  const ms = Math.max(h.search?.ms ?? 0, h.streams?.ms ?? 0);
  if (ms > 1500) return "slow";
  return "healthy";
}

const PILL: Record<string, string> = {
  healthy: "#22c55e",
  slow: "#f59e0b",
  down: "#ff4d6d",
  untested: "#9ca3af",
};

export function StreamHealthView() {
  const { account, toast, network, audioTier } = useApp();
  const [instances, setInstances] = useState(() => getInstanceHealth());
  const [busy, setBusy] = useState(false);
  const history = getResolveDiagnosticHistory();

  useEffect(() => {
    setInstances(getInstanceHealth());
  }, []);

  if (!isOwner(account)) {
    return (
      <div className="view">
        <header className="view-head"><h1>Stream Health</h1></header>
        <div className="empty-state">Not available.</div>
      </div>
    );
  }

  const sorted = [...instances].sort((a, b) => {
    const ra = statusOf(a.health);
    const rb = statusOf(b.health);
    const rank = { down: 0, slow: 1, untested: 2, healthy: 3 } as any;
    if (rank[ra] !== rank[rb]) return rank[ra] - rank[rb];
    return (b.health.cooldownUntil || 0) - (a.health.cooldownUntil || 0);
  });

  const attempted = history.length;
  const succeeded = history.filter((d: any) => d.source !== "none" && !d.error).length;
  const failed = attempted - succeeded;
  const rate = attempted ? Math.round((succeeded / attempted) * 100) : null;

  const checkAll = async () => {
    setBusy(true);
    try {
      await checkAllHosts();
      setInstances(getInstanceHealth());
      toast("Hosts re-checked");
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    clearInstanceHealth();
    setInstances(getInstanceHealth());
    toast("Server health reset");
  };

  const share = async () => {
    if (!history.length) { toast("No diagnostic to share"); return; }
    const version = await installedVersion();
    const hostOf = (u?: string) => { try { return u ? new URL(u).host : ""; } catch { return u || ""; } };
    const lines: string[] = [];
    lines.push(`ChaosBit diagnostics — v${version} — ${new Date().toLocaleString()}`);
    const ua = navigator.userAgent;
    const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iOS" : "Desktop";
    const webview = /wv\)/i.test(ua) || /WebView/i.test(ua) ? "WebView" : "Browser";
    lines.push(`Device: ${os} (${webview}) · Network: ${networkLabel(network)} · Quality: ${audioTier}`);
    lines.push("");
    history.forEach((d: any, idx: number) => {
      lines.push(`${idx + 1}) ${d.title} — ${d.artist} · ${new Date(d.startedAt).toLocaleTimeString()} · source: ${d.source}${d.videoId ? " · video " + d.videoId : ""}`);
      if (d.itag || d.mimeType || d.bitrate) {
        lines.push(`   ${[d.itag ? "itag " + d.itag : "", d.mimeType || "", d.bitrate ? d.bitrate + " kbps" : ""].filter(Boolean).join(" · ")}`);
      }
      for (const a of d.attempts) {
        const status = a.ok ? "ok" : `FAILED${a.status ? " " + a.status : ""}${a.error ? ": " + a.error : ""}`;
        lines.push(`   ${a.stage} ${hostOf(a.instance)} — ${status}${a.ms ? ` (${a.ms}ms)` : ""}`);
      }
      if (d.error) lines.push(`   error: ${d.error}`);
      lines.push("");
    });
    lines.push("Instance health:");
    for (const s of instances) {
      const st = s.health.streams.ok === true ? "up" : s.health.streams.ok === false ? "down" : "unknown";
      lines.push(`  ${hostOf(s.instance)} (${s.source}) — ${st}`);
    }
    const text = lines.join("\n");
    try {
      const { Share } = await import("@capacitor/share");
      await Share.share({ title: "ChaosBit diagnostics", text, dialogTitle: "Share diagnostics" });
    } catch {
      try {
        await navigator.clipboard?.writeText(text);
        toast("Diagnostics copied");
      } catch {
        toast("Could not share");
      }
    }
  };

  return (
    <div className="view">
      <header className="view-head">
        <h1>Stream Health</h1>
        <p>Per-device stream host status and resolve history.</p>
      </header>

      <section className="settings-card">
        <h2>Instances</h2>
        <ul style={{ listStyle: "none", padding: 0, margin: 0, fontSize: 12 }}>
          {sorted.map((s) => {
            const st = statusOf(s.health);
            const lastCheck = Math.max(s.health.search?.at || 0, s.health.streams?.at || 0);
            const err = s.health.search?.error || s.health.streams?.error;
            const fails = (s.health.search?.ok === false ? 1 : 0) + (s.health.streams?.ok === false ? 1 : 0);
            return (
              <li key={s.instance} style={{ padding: "6px 0", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.instance}</span>
                  <span style={{ color: PILL[st], fontWeight: 600, textTransform: "capitalize" }}>{st}</span>
                </div>
                <div style={{ opacity: 0.7, marginTop: 2 }}>
                  {s.source} · {lastCheck ? new Date(lastCheck).toLocaleString() : "never checked"}
                  {err ? ` · ${err}` : ""}
                  {fails ? ` · ${fails} failure(s)` : ""}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="settings-card">
        <h2>Today</h2>
        <div className="empty-state" style={{ textAlign: "left" }}>
          {attempted === 0 ? "No attempts yet" : `${attempted} attempted · ${succeeded} succeeded · ${failed} failed · ${rate}% success`}
        </div>
      </section>

      <section className="settings-card">
        <h2>Recent failures</h2>
        {history.filter((d: any) => d.source === "none" || d.error).length === 0 ? (
          <div className="empty-state">No failures recorded.</div>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: 0, fontSize: 12 }}>
            {history
              .filter((d: any) => d.source === "none" || d.error)
              .slice(0, 10)
              .map((d: any) => {
                const attempt = (d.attempts || []).find((a: any) => !a.ok);
                return (
                  <li key={d.startedAt} style={{ padding: "6px 0", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                    <div>{d.title} — {d.artist}</div>
                    <div style={{ opacity: 0.7 }}>
                      {new Date(d.startedAt).toLocaleString()} · {attempt ? `${attempt.stage} ${(() => { try { return new URL(attempt.instance).host; } catch { return attempt.instance; } })()}` : "unknown host"} · {attempt?.error || d.error || "failed"}
                    </div>
                  </li>
                );
              })}
          </ul>
        )}
      </section>

      <section className="settings-card">
        <h2>Actions</h2>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="pill-btn accent" disabled={busy} onClick={() => void checkAll()}>
            <RefreshCw size={14} /> {busy ? "Checking…" : "Check all now"}
          </button>
          <button className="pill-btn" onClick={reset}>
            <RotateCcw size={14} /> Reset health
          </button>
          <button className="pill-btn" onClick={() => void share()}>
            <Share2 size={14} /> Share diagnostics
          </button>
        </div>
      </section>
    </div>
  );
}