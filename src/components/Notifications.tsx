import { useEffect, useRef, useState } from "react";
import { Bell, Clock, Music2, X } from "lucide-react";
import { useNotifications } from "../state/notifications";
import { useApp } from "../state/store";

export function Notifications() {
  const [open, setOpen] = useState(false);
  const { releases, versions, markReleaseSeen, markVersionSeen, markAllRead, unread, loading } = useNotifications();
  const [tab, setTab] = useState<"new" | "catalogue">("new");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const { navigate, playTracks } = useApp();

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
    if (open && panelRef.current) {
      panelRef.current.focus();
    }
  }, [open]);

  const markAll = () => {
    markAllRead();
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
            <span className="notif-title">Notifications</span>
            <span className="notif-pill" aria-label={`${unread} unread`}>{unread}</span>
            <button className="notif-markall" onClick={markAll}>Mark all read</button>
          </div>

          <div className="notif-tabs" role="tablist" aria-label="Notification tabs">
            <button
              role="tab"
              aria-selected={tab === "new"}
              className={`notif-tab ${tab === "new" ? "active" : ""}`}
              onClick={() => setTab("new")}
            >
              What's New
              <span className="tab-pill pink">{unread}</span>
            </button>
            <button
              role="tab"
              aria-selected={tab === "catalogue"}
              className={`notif-tab ${tab === "catalogue" ? "active" : ""}`}
              onClick={() => setTab("catalogue")}
            >
              Catalogue
              <span className="tab-pill violet">v2.1</span>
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
                    <p>No new releases yet</p>
                  </div>
                ) : (
                  releases.map((r) => (
                    <div
                      key={r.id}
                      className={`release-row ${r.isNew ? "is-new" : "is-read"}`}
                      onClick={() => { markReleaseSeen(r.id); if (r.track) playTracks([r.track], 0, r.title); setOpen(false); }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); markReleaseSeen(r.id); } }}
                    >
                      <div className="icon-tile pink" aria-hidden="true">
                        <Music2 size={20} />
                      </div>
                      <div className="release-info">
                        <div className="release-title">{r.title}</div>
                        <div className="release-artist">{r.artist}</div>
                      </div>
                      <div className="release-time">{r.releasedAt}</div>
                      {r.isNew && <span className="release-new">NEW</span>}
                      <button
                        className="release-play"
                        aria-label={`Play ${r.title}`}
                        onClick={(e) => { e.stopPropagation(); markReleaseSeen(r.id); if (r.track) playTracks([r.track], 0, r.title); setOpen(false); }}
                      >
                        ▶
                      </button>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="tab-content">
                <div className="timeline">
                  {versions.map((v) => {
                    const isOpen = expanded.has(v.version);
                    return (
                    <div key={v.version} className={`timeline-entry ${v.isLatest ? "latest" : ""} ${v.isUpcoming ? "upcoming" : ""}`}>
                      <div className="icon-tile violet" aria-hidden="true">
                        <Clock size={18} />
                      </div>
                      <div className="timeline-card" onClick={() => { setExpanded((prev) => { const n = new Set(prev); if (n.has(v.version)) n.delete(v.version); else n.add(v.version); return n; }); markVersionSeen(v.version); }} role="button" tabIndex={0}>
                        <div className="timeline-row">
                          <div className="timeline-badge">{v.version}</div>
                          {v.isLatest && <span className="latest-pill">LATEST</span>}
                        </div>
                        <div className="timeline-date">{v.date}</div>
                        <div className="timeline-title">{v.title}</div>
                        {isOpen && (
                          <ul className="timeline-changes">
                            {v.changes.map((c) => <li key={c}>{c}</li>)}
                          </ul>
                        )}
                      </div>
                    </div>
                    );
                  })}
                </div>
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