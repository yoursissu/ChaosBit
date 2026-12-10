import { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import { loadGenreRow, GENRE_ROWS } from "../lib/api";
import type { Track } from "../types";
import { VERSIONS as VERSION_DATA } from "../data/versions";
import {
  catalogueDue,
  fetchCatalogue,
  noteLines,
  readCatalogueCache,
  type CatalogueEntry,
} from "../lib/updates";

export interface Release {
  id: string;
  title: string;
  artist: string;
  artworkUrl: string;
  releasedAt: string;
  isNew: boolean;
  trackId?: string;
  track?: any;
}

export interface Version {
  version: string;
  date: string;
  title: string;
  changes: string[];
  isLatest: boolean;
  isUpcoming: boolean;
  isRead: boolean;
  /** Full release notes from GitHub, when the entry comes from a release. */
  notes?: string;
  apkUrl?: string | null;
  pageUrl?: string;
}

const RELEASES_KEY = "chaosbit:notifications:releases:v1";
const VERSIONS_READ_KEY = "chaosbit:notifications:versions:read:v1";

function loadReleases(): Release[] {
  try {
    const raw = localStorage.getItem(RELEASES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveReleases(list: Release[]) {
  try {
    localStorage.setItem(RELEASES_KEY, JSON.stringify(list));
  } catch {
    /* quota */
  }
}

function formatReleaseDate(iso: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function loadVersionsRead(): Set<string> {
  try {
    const raw = localStorage.getItem(VERSIONS_READ_KEY);
    if (!raw) {
      // first run: treat all current versions as already seen
      return new Set(VERSION_DATA.map((v) => v.version));
    }
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed) : new Set(VERSION_DATA.map((v) => v.version));
  } catch {
    return new Set(VERSION_DATA.map((v) => v.version));
  }
}

function saveVersionsRead(set: Set<string>) {
  try {
    localStorage.setItem(VERSIONS_READ_KEY, JSON.stringify(Array.from(set)));
  } catch {
    /* quota */
  }
}

function isRecent(dateStr?: string): boolean {
  if (!dateStr) return true;
  const t = Date.parse(dateStr);
  if (isNaN(t)) return true;
  return Date.now() - t <= 7 * 24 * 60 * 60 * 1000;
}

function trackToRelease(t: Track): Release {
  return {
    id: `rel:${t.id}`,
    title: t.title,
    artist: t.artist,
    artworkUrl: t.artwork,
    releasedAt: t.releaseDate ? new Date(t.releaseDate).toLocaleDateString() : (t.year ?? "New"),
    isNew: isRecent(t.releaseDate),
    trackId: t.id,
    track: t,
  };
}

interface NotificationContextValue {
  releases: Release[];
  versions: Version[];
  loading: boolean;
  /** Catalogue load state, for the retry and empty states. */
  catalogueStatus: "idle" | "loading" | "ready" | "error";
  /** Re-reads GitHub releases; `force` ignores the six-hour cache window. */
  refreshCatalogue: (force?: boolean) => Promise<void>;
  markReleaseSeen: (id: string) => void;
  markVersionSeen: (version: string) => void;
  markAllRead: () => void;
  unread: number;
  refresh: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const [releases, setReleases] = useState<Release[]>(() => loadReleases());
  const [versionsRead, setVersionsRead] = useState<Set<string>>(() => loadVersionsRead());
  const [catalogue, setCatalogue] = useState<CatalogueEntry[] | null>(() => readCatalogueCache()?.entries ?? null);
  const [catalogueStatus, setCatalogueStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const catalogueBusy = useRef(false);
  const [loading, setLoading] = useState(false);
  const fetchedRef = useRef(false);

  /**
   * Catalogue entries come from GitHub releases. The bundled list is used only
   * when nothing could ever be loaded, and never adds a duplicate tag.
   */
  const versions: Version[] = (() => {
    const fromGithub: Version[] = (catalogue ?? []).map((entry, i) => {
      // GitHub bodies often repeat the release name as their first line.
      const lines = entry.notes.split(/\r?\n/);
      const first = (lines[0] ?? "").replace(/[#>*_`]/g, "").trim().toLowerCase();
      const wanted = entry.title.replace(/[#>*_`]/g, "").trim().toLowerCase();
      // Drop a leading line that is just the release name again.
      if (wanted && (first === wanted || first.startsWith(wanted) || wanted.startsWith(first))) lines.shift();
      const notes = lines.join("\n").replace(/^\s+/, "").trim();
      return {
      version: entry.version,
      date: formatReleaseDate(entry.publishedAt),
      title: entry.title,
      changes: noteLines(notes || entry.notes, 6),
      isLatest: i === 0,
      isUpcoming: false,
      isRead: versionsRead.has(entry.version),
      notes: notes || entry.notes,
      apkUrl: entry.apkUrl,
      pageUrl: entry.pageUrl,
      };
    });
    if (fromGithub.length) return fromGithub;
    const seen = new Set(fromGithub.map((v) => v.version.toLowerCase()));
    return VERSION_DATA.filter((v) => {
      const key = v.version.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).map((v) => ({
      version: v.version,
      date: v.date,
      title: v.title,
      changes: v.changes,
      isLatest: v.status === "latest",
      isUpcoming: v.status === "coming-soon",
      isRead: versionsRead.has(v.version),
    }));
  })();

  const refreshCatalogue = useCallback(async (force = false) => {
    if (!force && !catalogueDue()) return;
    if (catalogueBusy.current) return;
    catalogueBusy.current = true;
    const firstLoad = !readCatalogueCache();
    setCatalogueStatus("loading");
    try {
      const entries = await fetchCatalogue();
      setCatalogue(entries);
      setCatalogueStatus("ready");
      // When release notifications are disabled, keep every version read so no
      // What's New badge or entry is created.
      let releaseNotif = true;
      try {
        releaseNotif = localStorage.getItem("chaosbit:about:releaseNotifications:v1") !== "false";
      } catch {
        releaseNotif = true;
      }
      if (!releaseNotif) {
        setVersionsRead((prev) => {
          const next = new Set(prev);
          entries.forEach((entry) => next.add(entry.version));
          saveVersionsRead(next);
          return next;
        });
      }
      // History the device has never seen must not inflate the badge.
      // This also migrates older installs whose stored read-set used a different
      // version scheme (so every catalogue entry looked unread).
      setVersionsRead((prev) => {
        const catalogueVersions = entries.map((e) => e.version);
        const hasOverlap = catalogueVersions.some((v) => prev.has(v));
        if (!firstLoad && hasOverlap) return prev;
        const next = new Set(prev);
        catalogueVersions.forEach((v) => next.add(v));
        saveVersionsRead(next);
        return next;
      });
    } catch {
      setCatalogueStatus("error");
    } finally {
      catalogueBusy.current = false;
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const rows = GENRE_ROWS.slice(0, 2);
      const arrays = await Promise.all(rows.map((r) => loadGenreRow(r, 8).catch(() => [] as Track[])));
      const seenIds = new Set<string>();
      const candidates: Track[] = [];
      for (const arr of arrays) {
        for (const t of arr) {
          if (seenIds.has(t.id)) continue;
          seenIds.add(t.id);
          candidates.push(t);
        }
      }
      setReleases((prev) => {
        const existingIds = new Set(prev.map((r) => r.id));
        const merged = [...prev];
        // prepend new ones
        const newOnes: Release[] = [];
        for (const t of candidates) {
          const rel = trackToRelease(t);
          if (existingIds.has(rel.id)) continue;
          newOnes.push(rel);
        }
        // newest first
        const next = [...newOnes.reverse(), ...merged];
        // dedupe by id
        const deduped: Release[] = [];
        const seen = new Set<string>();
        for (const r of next) {
          if (seen.has(r.id)) continue;
          seen.add(r.id);
          deduped.push(r);
        }
        saveReleases(deduped);
        return deduped;
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;
    void refresh();
    void refreshCatalogue();
    const interval = window.setInterval(() => void refresh(), 30 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [refresh, refreshCatalogue]);

  const markReleaseSeen = useCallback((id: string) => {
    setReleases((prev) => {
      const next = prev.map((r) => (r.id === id ? { ...r, isNew: false } : r));
      saveReleases(next);
      return next;
    });
  }, []);

  const markVersionSeen = useCallback((version: string) => {
    setVersionsRead((prev) => {
      const next = new Set(prev);
      next.add(version);
      saveVersionsRead(next);
      return next;
    });
  }, []);

  const markAllRead = useCallback(() => {
    setReleases((prev) => {
      const next = prev.map((r) => ({ ...r, isNew: false }));
      saveReleases(next);
      return next;
    });
    setVersionsRead(() => {
      const next = new Set(VERSION_DATA.map((v) => v.version));
      const cached = readCatalogueCache();
      if (cached?.entries) cached.entries.forEach((e: any) => next.add(e.version));
      saveVersionsRead(next);
      return next;
    });
  }, []);

  const unread = releases.filter((r) => r.isNew).length + versions.filter((v) => !v.isRead).length;

  return (
    <NotificationContext.Provider
      value={{
        releases,
        versions,
        loading,
        catalogueStatus,
        refreshCatalogue,
        markReleaseSeen,
        markVersionSeen,
        markAllRead,
        unread,
        refresh,
      }}
    >
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error("useNotifications must be used within NotificationsProvider");
  return ctx;
}
