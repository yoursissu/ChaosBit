import { useEffect, useRef, useState } from "react";
import { Bell, Clock, Download, Play, RefreshCw, X } from "lucide-react";
import { useNotifications } from "../state/notifications";
import { useApp } from "../state/store";
import { useI18n } from "../i18n";
import { ReleaseNotes } from "./ReleaseNotes";
import { PinnedUpdateCard } from "./PinnedUpdateCard";
import { useUpdate } from "../state/update";
import { installApk } from "../lib/updates";

export function Notifications() {
  const [open, setOpen] = useState(false);
  const {
    releases,
    versions,
    catalogueStatus,
    refreshCatalogue,
    markReleaseSeen,
    markVersionSeen,
    markAllRead,
    unread,
    loading,
  } = useNotifications();
  const [downloading, setDownloading] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [tab, setTab] = useState<"new" | "catalogue">("new");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const { navigate, playTracks, toast } = useApp();
  const { t } = useI18n();
  const { check } = useUpdate();

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", handler); document.removeEventListener("keydown", esc); };
  }, []);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
    // The Catalogue refreshes when it is opened (at most once per six hours).
    if (tab === "catalogue") void refreshCatalogue();
    // What's New asks for a newer app version (at most once a day, never blocking).
    if (tab === "new") void check();
  }, [open, tab, refreshCatalogue, check]);

  const markAll = () => {
    markAllRead();
  };

  const download = async (version: string, apkUrl: string | null | undefined, apkName: string, pageUrl?: string) => {
    if (downloading) return;
    if (!apkUrl) {
      if (pageUrl) window.open(pageUrl, "_blank", "noopener,noreferrer");
      else toast("This version has no download link");
      return;
    }
    setDownloading(version);
    setProgress(0);
    try {
      await installApk(apkUrl, apkName || `ChaosBit-${version}.apk`, setProgress);
    } catch {
      toast("Download failed, please try again");
    } finally {
      setDownloading(null);
      setProgress(0);
    }
  };


  return (
    <div className="notif-wrap" ref={ref}>
      <button
        className={`notif-bell ${unread > 0 ? "has-unread" : ""}`}
        onClick={() => setOpen((o) => !o)}
        aria-label="Notifications"
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Bell size={17} />
        {unread > 0 && (
          <span className="notif-badge">{unread > 99 ? "99+" : unread}</span>
        )}
      </button>

      {open && (
        <div
          ref={panelRef}
          className="notif-panel"
          role="dialog"
          aria-label="Notifications"
          tabIndex={-1}
        >
          <div className="notif-drag-handle" aria-hidden="true" />
          <button
            className="notif-close"
            onClick={() => setOpen(false)}
            aria-label="Close notifications"
          >
            <X size={18} />
          </button>

          <div className="notif-header">
            <span className="notif-title">{t("notifications.title")}</span>
            {unread > 0 && <span className="notif-pill" aria-label={`${unread} unread`}>{unread}</span>}
            <button className="notif-markall" onClick={markAll}>{t("notifications.markAllRead")}</button>
          </div>

          <div className="notif-tabs" role="tablist" aria-label="Notification tabs">
            <button
              role="tab"
              aria-selected={tab === "new"}
              className={`notif-tab ${tab === "new" ? "active" : ""}`}
              onClick={() => setTab("new")}
            >
              {t("notifications.whatsNew")}
              {unread > 0 && <span className="tab-pill pink">{unread}</span>}
            </button>
            <button
              role="tab"
              aria-selected={tab === "catalogue"}
              className={`notif-tab ${tab === "catalogue" ? "active" : ""}`}
              onClick={() => { setTab("catalogue"); void refreshCatalogue(); }}
            >
              {t("notifications.catalogue")}
              <span className="tab-pill violet">{versions[0]?.version ?? ""}</span>
            </button>
            <span className={`tab-underline ${tab}`} />
          </div>

          <div className="notif-body notif-tab-body" role="tabpanel">
            {tab === "new" ? (
              <div className="tab-content">
                {loading ? (
                  <div className="notif-skeleton-list" aria-hidden="true">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="notif-skeleton-row">
                        <div className="skeleton-art" />
                        <div className="skeleton-lines">
                          <div className="skeleton-line" />
                          <div className="skeleton-line short" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : releases.length === 0 ? (
                  <div className="notif-empty">
                    <span className="notif-empty-icon" aria-hidden="true">♪</span>
                    <p>{t("notifications.noReleases")}</p>
                  </div>
                ) : (
                  <div className="wn-grid wn-grid-drawer">
                    {releases.map((r) => (
                    <div
                      key={r.id}
                      className={`wn-card ${r.isNew ? "is-new" : "is-read"}`}
                      onClick={() => { markReleaseSeen(r.id); if (r.track) playTracks([r.track], 0, r.title); setOpen(false); }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); markReleaseSeen(r.id); } }}
                    >
                      <div className="wn-art">
                        {(r.track?.artwork || (r as any).artworkUrl) ? <img src={r.track?.artwork || (r as any).artworkUrl} alt="" /> : <div className="art-fallback" />}
                      </div>
                      <div className="wn-body">
                        <span className={`wn-tag ${r.isNew ? "new" : ""}`}>{r.isNew ? "New release" : "Release"}</span>
                        <div className="wn-title">{r.title}</div>
                        <div className="wn-artist">{r.artist}</div>
                        <div className="wn-date">{r.releasedAt}</div>
                      </div>
                      <button
                        className="wn-play"
                        aria-label={`Play ${r.title}`}
                        onClick={(e) => { e.stopPropagation(); markReleaseSeen(r.id); if (r.track) playTracks([r.track], 0, r.title); setOpen(false); }}
                      >
                        <Play size={14} fill="currentColor" />
                      </button>
                    </div>
                  ))}
                  </div>
                )}
                <div className="notif-pinned" style={{ marginTop: 12 }}>
                  <PinnedUpdateCard />
                </div>
              </div>
            ) : (
              <div className="tab-content">
                {catalogueStatus === "error" && versions.length === 0 ? (
                  <div className="notif-empty">
                    <p>{t("notifications.couldNotLoad")}</p>
                    <button className="pill-btn" onClick={() => void refreshCatalogue(true)}>
                      <RefreshCw size={14} /> Retry
                    </button>
                  </div>
                ) : (
                  <div className="timeline">
                    {versions.map((v) => {
                      const isOpen = expanded.has(v.version);
                      const preview = v.notes
                        ? v.notes
                            .split(/\r?\n/)
                            .map((line) => line.replace(/^[\s*#>\-–•]+/, "").replace(/\*\*/g, "").trim())
                            .filter(Boolean)
                            .slice(0, 2)
                        : v.changes.slice(0, 2);
                      return (
                        <div key={v.version} className={`timeline-entry ${v.isLatest ? "latest" : ""} ${v.isUpcoming ? "upcoming" : ""}`}>
                          <div className="icon-tile violet" aria-hidden="true">
                            <Clock size={18} />
                          </div>
                          <div
                            className="timeline-card"
                            onClick={() => {
                              setExpanded((prev) => {
                                const n = new Set(prev);
                                if (n.has(v.version)) n.delete(v.version);
                                else n.add(v.version);
                                return n;
                              });
                              markVersionSeen(v.version);
                            }}
                            role="button"
                            tabIndex={0}
                            aria-expanded={isOpen}
                          >
                            <div className="timeline-row">
                              <div className="timeline-badge">{v.version}</div>
                              {v.isLatest && <span className="latest-pill">LATEST</span>}
                            </div>
                            <div className="timeline-date">{v.date}</div>
                            <div className="timeline-title">{v.title}</div>
                            {isOpen ? (
                              v.notes ? (
                                <div className="timeline-full">
                                  <ReleaseNotes text={v.notes} />
                                  <div className="timeline-actions">
                                    <button
                                      className="timeline-download"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void download(v.version, v.apkUrl, v.apkUrl ? `ChaosBit-${v.version}.apk` : "", v.pageUrl);
                                      }}
                                      disabled={Boolean(downloading)}
                                    >
                                      <Download size={14} />
                                      {downloading === v.version ? `${progress}%` : v.apkUrl ? "Download APK" : "Open on GitHub"}
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <ul className="timeline-changes">
                                  {v.changes.map((c) => <li key={c}>{c}</li>)}
                                </ul>
                              )
                            ) : (
                              preview.length > 0 && (
                                <p className="timeline-preview">{preview.join(" · ")}</p>
                              )
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="notif-footer">
            <a href="#" onClick={(e) => { e.preventDefault(); setOpen(false); navigate({ type: "notifications" }); }}>View all notifications</a>
          </div>
        </div>
      )}
    </div>
  );
}