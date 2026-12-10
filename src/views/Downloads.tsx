import { useState } from "react";
import { CloudDownload, Play, Trash2, HardDrive } from "lucide-react";
import { useApp } from "../state/store";
import { useI18n } from "../i18n";
import { TrackList } from "../components/TrackList";
import { formatLongTime } from "../lib/utils";

function formatBytes(b: number): string {
  if (!b) return "0 B";
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function DownloadsView() {
  const { t } = useI18n();
  const { downloads, playTracks, removeDownload, toast, settings } = useApp();
  const [showHelp, setShowHelp] = useState(false);
  const entries = Object.values(downloads).sort((a, b) => b.savedAt - a.savedAt);
  const tracks = entries.map((e) => ({ ...e.track, artwork: e.artworkUrl ?? e.track.artwork }));
  const totalBytes = entries.reduce((s, e) => s + (e.size || 0), 0);
  const autoCount = entries.filter((e) => e.source === "auto").length;

  const [confirmClearAuto, setConfirmClearAuto] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const clearAuto = async () => {
    const auto = entries.filter((e) => e.source === "auto");
    for (const e of auto) await removeDownload(e.track.id);
    toast(`Cleared ${auto.length} auto-cached track${auto.length === 1 ? "" : "s"}`);
    setConfirmClearAuto(false);
  };
  const clearAll = async () => {
    for (const e of entries) await removeDownload(e.track.id);
    toast("Cleared all downloads");
    setConfirmClearAll(false);
  };

  return (
    <div className="view view-local">
      <header className="view-head">
        <h1>Offline</h1>
        <p>
          Saved to this browser with IndexedDB so they keep playing without a network hop. {tracks.length} track
          {tracks.length === 1 ? "" : "s"}
          {tracks.length ? ` · ${formatLongTime(tracks.reduce((s, t) => s + t.duration, 0))}` : ""}
        </p>
      </header>

      <div className="offline-banner">
        <CloudDownload size={18} />
        <span>
          Downloads are stored locally and play from disk. Removing one frees its space immediately.
        </span>
        <button
          className="pill-btn"
          onClick={() => {
            if (!tracks.length) {
              toast("Nothing saved offline yet");
              return;
            }
            playTracks(tracks, 0, "Offline");
          }}
        >
          <Play size={14} fill="currentColor" /> Play all
        </button>
      </div>

      <div className="storage-summary">
        <HardDrive size={16} />
        <span>
          {formatBytes(totalBytes)} used · {entries.length} track{entries.length === 1 ? "" : "s"} · limit{" "}
          {settings.storageLimitMB == null ? "Unlimited" : `${settings.storageLimitMB} MB`}
        </span>
      </div>

      {entries.length === 0 && (
        <div className="empty-state">
          {t("downloads.empty")}
          <div style={{ marginTop: 12 }}>
            <button className="pill-btn accent" onClick={() => setShowHelp((v) => !v)}>
              {t("downloads.how")}
            </button>
          </div>
          {showHelp && <p style={{ marginTop: 8 }}>{t("downloads.help")}</p>}
        </div>
      )}
      <TrackList
        tracks={tracks}
        label="Offline"
        onRemove={(t) => void removeDownload(t.id)}
        emptyMessage=""
      />

      {entries.length > 0 && (
        <div className="storage-details">
          <h3>Storage details</h3>
          <ul className="storage-list">
            {entries.map((e) => (
              <li key={e.track.id} className="storage-row">
                <span className="storage-name">{e.track.title}</span>
                <span className={`storage-source ${e.source}`}>{e.source === "auto" ? "Auto" : "Manual"}</span>
                <span className="storage-size">{formatBytes(e.size || 0)}</span>
                <span className="storage-date">{new Date(e.savedAt).toLocaleDateString()}</span>
                <button className="icon-btn" onClick={() => void removeDownload(e.track.id)} aria-label="Remove">
                  <Trash2 size={14} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {entries.length > 0 && (
        <div className="storage-actions">
          <button className="pill-btn" onClick={() => setConfirmClearAuto(true)} disabled={autoCount === 0}>
            <Trash2 size={14} /> Clear auto-cached ({autoCount})
          </button>
          <button className="pill-btn danger" onClick={() => setConfirmClearAll(true)}>
            <Trash2 size={14} /> Clear all downloads
          </button>
        </div>
      )}

      {confirmClearAuto && (
        <div className="confirm-overlay">
          <div className="confirm-box">
            <p>Clear all auto-cached tracks? Manual downloads are kept.</p>
            <div className="confirm-actions">
              <button className="pill-btn" onClick={() => setConfirmClearAuto(false)}>Cancel</button>
              <button className="pill-btn danger" onClick={() => void clearAuto()}>Clear</button>
            </div>
          </div>
        </div>
      )}
      {confirmClearAll && (
        <div className="confirm-overlay">
          <div className="confirm-box">
            <p>Clear ALL downloads? This frees all space.</p>
            <div className="confirm-actions">
              <button className="pill-btn" onClick={() => setConfirmClearAll(false)}>Cancel</button>
              <button className="pill-btn danger" onClick={() => void clearAll()}>Clear all</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}