import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Bell, Search as SearchIcon, Clock, Play } from "lucide-react";
import { useApp } from "../state/store";
import { useNotifications } from "../state/notifications";
import { useUpdate } from "../state/update";
import { PinnedUpdateCard } from "../components/PinnedUpdateCard";

type Filter = "all" | "unread" | "new" | "catalogue";

interface Item {
  id: string;
  kind: "release" | "version";
  title: string;
  preview: string;
  time: string;
  category: string;
  accent: "pink" | "violet";
  isNew: boolean;
  artworkUrl?: string;
  track?: any;
  version?: string;
  changes?: string[];
  isLatest?: boolean;
}

export function NotificationsView() {
  const { navigate, goBack, navDepth, playTracks } = useApp();
  const { releases, versions, markReleaseSeen, markVersionSeen, markAllRead, unread } = useNotifications();
  const { check } = useUpdate();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState(20);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const items: Item[] = useMemo(() => {
    const list: Item[] = [];
    releases.forEach((r) => {
      list.push({
        id: r.id,
        kind: "release",
        title: r.title,
        preview: r.artist,
        time: r.releasedAt,
        category: "New Release",
        accent: "pink",
        isNew: r.isNew,
        artworkUrl: r.artworkUrl,
        track: r.track,
      });
    });
    versions.forEach((v) => {
      list.push({
        id: v.version,
        kind: "version",
        title: v.title,
        preview: v.changes.join(" · "),
        time: v.date,
        category: "Update",
        accent: "violet",
        isNew: !v.isRead,
        version: v.version,
        changes: v.changes,
        isLatest: v.isLatest,
      });
    });
    return list;
  }, [releases, versions]);

  const filtered = useMemo(() => {
    let list = items;
    if (filter === "unread") list = list.filter((i) => i.isNew);
    if (filter === "new") list = list.filter((i) => i.kind === "release");
    if (filter === "catalogue") list = list.filter((i) => i.kind === "version");
    if (query.trim()) {
      const q = query.toLowerCase();
      list = list.filter((i) => i.title.toLowerCase().includes(q) || i.preview.toLowerCase().includes(q));
    }
    return list;
  }, [items, filter, query]);

  useEffect(() => {
    setVisible(20);
  }, [filter, query]);

  // Opening the What's New filter re-reads the update state (cached for a day).
  useEffect(() => {
    if (filter === "new") void check();
  }, [filter, check]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const obs = new IntersectionObserver((entries) => {
      if (entries[0]?.isIntersecting) {
        setVisible((v) => Math.min(v + 20, filtered.length));
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [filtered.length]);

  const shown = filtered.slice(0, visible);

  const handleClick = (item: Item) => {
    if (item.kind === "release") markReleaseSeen(item.id);
    else markVersionSeen(item.id);
  };

  return (
    <div className="notif-page">
      <div className="notif-page-container">
        <button className="notif-page-back" onClick={() => (navDepth > 1 ? goBack() : navigate({ type: "home" }))} aria-label="Back">
          <ArrowLeft size={18} />
        </button>
        <div className="notif-page-header">
          <div>
            <h1>All Notifications</h1>
            <p className="notif-page-sub">{unread > 0 ? `${unread} unread` : "All caught up"}</p>
          </div>
          <button className="notif-page-markall" onClick={markAllRead}>Mark all read</button>
        </div>

        <div className="notif-page-search">
          <SearchIcon size={16} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notifications..."
            aria-label="Search notifications"
          />
        </div>

        <div className="notif-page-filters">
          {(["all", "unread", "new", "catalogue"] as Filter[]).map((f) => (
            <button
              key={f}
              className={`notif-page-pill ${filter === f ? "active" : ""}`}
              onClick={() => setFilter(f)}
            >
              {f === "all" ? "All" : f === "unread" ? "Unread" : f === "new" ? "What's New" : "Catalogue"}
            </button>
          ))}
        </div>

        <div className="notif-page-list">
          {shown.filter((i) => i.kind === "release").length > 0 && (
            <div className="wn-grid">
              {shown.filter((i) => i.kind === "release").map((item) => (
                <div
                  key={item.id}
                  className={`wn-card ${item.isNew ? "is-new" : "is-read"}`}
                  onClick={() => { handleClick(item); if (item.track) playTracks([item.track], 0, item.title); }}
                  role="button"
                  tabIndex={0}
                >
                  <div className="wn-art">
                    {(item.track?.artwork || item.artworkUrl) ? <img src={item.track?.artwork || item.artworkUrl} alt="" /> : <div className="art-fallback" />}
                  </div>
                  <div className="wn-body">
                    <span className={`wn-tag ${item.isNew ? "new" : ""}`}>{item.isNew ? "New release" : "Release"}</span>
                    <div className="wn-title">{item.title}</div>
                    <div className="wn-artist">{item.preview}</div>
                    <div className="wn-date">{item.time}</div>
                  </div>
                  <button
                    className="wn-play"
                    aria-label={`Play ${item.title}`}
                    onClick={(e) => { e.stopPropagation(); handleClick(item); if (item.track) playTracks([item.track], 0, item.title); }}
                  >
                    <Play size={14} fill="currentColor" />
                  </button>
                </div>
              ))}
            </div>
          )}
          {shown.filter((i) => i.kind === "version").map((item) => (
            <div
              key={item.id}
              className={`notif-page-card ${item.isNew ? "unread" : "read"}`}
              onClick={() => handleClick(item)}
              role="button"
              tabIndex={0}
            >
              <div className="notif-page-thumb">
                <div className="icon-tile violet"><Clock size={18} /></div>
              </div>
              <div className="notif-page-card-body">
                <div className="notif-page-card-title">{item.title}</div>
                <div className="notif-page-card-preview">{item.preview}</div>
                <div className="notif-page-card-meta">
                  <Clock size={12} />
                  <span>{item.time}</span>
                  <span className={`notif-page-tag ${item.accent}`}>{item.category}</span>
                </div>
              </div>
              {item.isNew && <span className="notif-page-dot" />}
            </div>
          ))}
          {shown.length === 0 && (
            <div className="notif-page-empty">
              <Bell size={32} />
              <p>{filter === "unread" ? "No unread notifications — you're all caught up" : "No notifications yet"}</p>
            </div>
          )}
          {filter === "new" && (
            <div className="notif-pinned" style={{ marginTop: 12 }}>
              <PinnedUpdateCard />
            </div>
          )}
          <div ref={sentinelRef} />
        </div>
      </div>
    </div>
  );
}