import { useEffect, useState } from "react";
import { RefreshCw, RotateCcw, Share2 } from "lucide-react";
import { useApp } from "../state/store";
import { MyServerField } from "../components/MyServerField";
import { isOwner } from "../lib/owner";
import {
  getInstanceHealth,
  getDayStats,
  clearInstanceHealth,
  checkAllHosts,
  listSources,
  refreshSourceHealth,
  lastServedSource,
  getResolveDiagnosticHistory,
  scrubDiagnostics,
} from "../lib/streams";
import type { InstanceHealth, InstanceStatus } from "../lib/streams";
import { installedVersion } from "../lib/updates";
import { networkLabel } from "../lib/network";

type SourceState = "healthy" | "slow" | "cooldown" | "blocked" | "failed" | "untested";

function statusOf(h: InstanceHealth): SourceState {
  const cooling = h.cooldownUntil > Date.now();
  const never = (h.search?.ok ?? null) === null && (h.streams?.ok ?? null) === null;
  if (h.streams?.ok === false) return "blocked";
  if (cooling) return "cooldown";
  if (h.search?.ok === false) return "failed";
  if (never) return "untested";
  const ms = Math.max(h.search?.ms ?? 0, h.streams?.ms ?? 0);
  if (ms > 1500) return "slow";
  return "healthy";
}

function stageText(stage: { ok: boolean | null; ms?: number; error?: string } | undefined): string {
  if (!stage || stage.ok === null) return "not checked";
  if (stage.ok) return `OK${stage.ms ? ` ${stage.ms} ms` : ""}`;
  return `failed${stage.error ? `: ${stage.error}` : ""}`;
}

const STATUS_LABEL: Record<SourceState, string> = {
  healthy: "Healthy",
  slow: "Slow",
  cooldown: "Cooling down",
  blocked: "Streams blocked",
  failed: "Failed",
  untested: "Not checked",
};

const PILL: Record<SourceState, string> = {
  healthy: "#22c55e",
  slow: "#f59e0b",
  cooldown: "#a78bfa",
  blocked: "#ff4d6d",
  failed: "#ff4d6d",
  untested: "#9ca3af",
};

function hostOf(url: string | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

export function StreamHealthView() {
  const { account, toast, network, audioTier } = useApp();
  const [instances, setInstances] = useState<InstanceStatus[]>([]);
  const [sources, setSources] = useState(() => listSources());
  const [busy, setBusy] = useState(false);
  const history = getResolveDiagnosticHistory();
  const served = lastServedSource();
  const servedDiag = history.find((d) => !d.error && d.servedBy) ?? null;

  const reload = () => {
    setInstances(getInstanceHealth());
    setSources(listSources());
  };

  useEffect(() => {
    let alive = true;
    void refreshSourceHealth()
      .catch(() => undefined)
      .then(() => {
        if (!alive) return;
        setInstances(getInstanceHealth());
        setSources(listSources());
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!isOwner(account)) {
    return (
      <div className="view">
        <header className="view-head"><h1>Stream Health</h1></header>
        <div className="empty-state">Not available.</div>
      </div>
    );
  }

  const healthFor = (instance: string): InstanceHealth | undefined =>
    instances.find((i) => i.instance === instance)?.health;

  const checkAll = async () => {
    setBusy(true);
    try {
      await checkAllHosts();
      reload();
      toast("Sources re-checked");
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    clearInstanceHealth();
    reload();
    toast("Server health reset");
  };

  const share = async () => {
    if (!history.length) { toast("No diagnostic to share"); return; }
    const report = scrubDiagnostics(history);
    const version = await installedVersion();
    const lines: string[] = [];
    lines.push(`ChaosBit diagnostics — v${version} — ${new Date().toLocaleString()}`);
    const ua = navigator.userAgent;
    const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad/i.test(ua) ? "iOS" : "Desktop";
    const webview = /wv\)/i.test(ua) || /WebView/i.test(ua) ? "WebView" : "Browser";
    lines.push(`Device: ${os} (${webview}) · Network: ${networkLabel(network)} · Quality: ${audioTier}`);
    lines.push("");
    report.forEach((d, idx) => {
      lines.push(`${idx + 1}) ${d.title} — ${d.artist} · ${new Date(d.startedAt).toLocaleTimeString()} · source: ${d.source}${d.videoId ? " · video " + d.videoId : ""}`);
      if (d.itag || d.mimeType || d.bitrate) {
        lines.push(`   ${[d.itag ? "itag " + d.itag : "", d.mimeType || "", d.bitrate ? d.bitrate + " kbps" : ""].filter(Boolean).join(" · ")}`);
      }
      for (const a of d.attempts) {
        const status = a.ok
          ? "ok"
          : `FAILED${a.status ? " " + a.status : ""}${a.category ? " " + a.category : ""}${a.error ? ": " + a.error : ""}`;
        lines.push(`   ${a.stage} ${hostOf(a.instance)} — ${status}${a.ms ? ` (${a.ms}ms)` : ""}`);
      }
      lines.push(`   reason: ${d.reason ?? "unknown"}${d.category ? ` (${d.category})` : ""}`);
      if (d.error) lines.push(`   error: ${d.error}`);
      lines.push("");
    });
    lines.push("Ranked sources:");
    for (const s of sources) {
      const health = healthFor(s.instance ?? s.id);
      const st = health ? statusOf(health) : "untested";
      lines.push(`  #${s.rank + 1} ${s.label} (${s.kind}) — ${st}`);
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

  const day = getDayStats();
  const attempted = day.attempts;
  const succeeded = day.success;
  const failed = day.fail;
  const rate = attempted ? Math.round((succeeded / attempted) * 100) : null;
  const failures = history.filter(
    (d) => d.source === "none" || d.error || (d.attempts ?? []).some((a) => a.stage === "playback" && !a.ok)
  );

  return (
    <div className="view">
      <header className="view-head">
        <h1>Stream Health</h1>
        <p>Ranked playback sources, health and resolve history.</p>
      </header>

      <section className="settings-card">
        <h2>Sources</h2>
        <ul style={{ listStyle: "none", padding: 0, margin: 0, fontSize: 12 }}>
          {sources.map((source) => {
            const instance = source.instance ?? source.id;
            const health = healthFor(instance);
            const st = health ? statusOf(health) : "untested";
            const lastCheck = health ? Math.max(health.search?.at || 0, health.streams?.at || 0) : 0;
            const ms = health ? Math.max(health.search?.ms ?? 0, health.streams?.ms ?? 0) : 0;
            return (
              <li key={source.id} style={{ padding: "7px 0", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    <span style={{ opacity: 0.55 }}>#{source.rank + 1}</span>{" "}
                    {source.label}
                  </span>
                  <span style={{ color: PILL[st], fontWeight: 600, whiteSpace: "nowrap" }}>
                    {STATUS_LABEL[st]}
                  </span>
                </div>
                <div style={{ opacity: 0.7, marginTop: 2 }}>
                  {source.kind === "self-hosted-piped" ? "My Server" : "Public Piped"}
                  {" · "}
                  {lastCheck ? new Date(lastCheck).toLocaleString() : "never checked"}
                  {ms ? ` · ${ms} ms` : ""}
                </div>
                <div style={{ opacity: 0.7, marginTop: 1 }}>
                  Search: {stageText(health?.search)} · Streams: {stageText(health?.streams)}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="settings-card">
        <h2>My server</h2>
        <p style={{ fontSize: 12, opacity: 0.75, margin: "0 0 8px" }}>
          Your own Piped server is tried first. Leave it empty to use public servers.
        </p>
        <MyServerField onChange={reload} />
      </section>

      <section className="settings-card">
        <h2>Last song</h2>
        {served && servedDiag ? (
          <div className="empty-state" style={{ textAlign: "left" }}>
            <div>{servedDiag.title} — {servedDiag.artist}</div>
            <div style={{ opacity: 0.7, marginTop: 2 }}>
              Served by {served.label} · {served.host} · {new Date(served.at).toLocaleString()}
              {servedDiag.mimeType ? ` · ${servedDiag.mimeType}` : ""}
              {servedDiag.bitrate ? ` · ${servedDiag.bitrate} kbps` : ""}
            </div>
            {servedDiag.matchScore !== undefined && (
              <div style={{ opacity: 0.7, marginTop: 2 }}>
                Match score {servedDiag.matchScore}/100
                {servedDiag.matchReasons?.length ? ` · ${servedDiag.matchReasons.join(", ")}` : ""}
              </div>
            )}
            {servedDiag.candidates?.length ? (
              <div style={{ opacity: 0.6, marginTop: 2 }}>
                Tried {servedDiag.candidates.length} candidate{servedDiag.candidates.length === 1 ? "" : "s"}
              </div>
            ) : null}
          </div>
        ) : (
          <div className="empty-state">No song served yet.</div>
        )}
      </section>

      <section className="settings-card">
        <h2>Today</h2>
        <div className="empty-state" style={{ textAlign: "left" }}>
          {attempted === 0 ? "No attempts yet" : `${attempted} attempted · ${succeeded} succeeded · ${failed} failed · ${rate}% success`}
        </div>
      </section>

      <section className="settings-card">
        <h2>Recent failures</h2>
        {failures.length === 0 ? (
          <div className="empty-state">No failures recorded.</div>
        ) : (
          <ul style={{ listStyle: "none", padding: 0, margin: 0, fontSize: 12 }}>
            {failures.slice(0, 10).map((d) => {
              const attempt = (d.attempts || []).find((a) => !a.ok);
              return (
                <li key={d.startedAt} style={{ padding: "6px 0", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
                  <div>{d.title} — {d.artist}</div>
                  <div style={{ opacity: 0.7 }}>
                    {new Date(d.startedAt).toLocaleString()} · {attempt ? `${attempt.stage} ${hostOf(attempt.instance)}${attempt.category ? ` (${attempt.category})` : ""}` : "unknown host"} · {attempt?.error || d.error || d.reason || "failed"}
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
