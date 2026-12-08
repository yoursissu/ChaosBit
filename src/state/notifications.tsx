import { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import { loadGenreRow, GENRE_ROWS } from "../lib/api";
import type { Track } from "../types";
import { VERSIONS as VERSION_DATA } from "../data/versions";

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
  const [loading, setLoading] = useState(false);
  const fetchedRef = useRef(false);

  const versions: Version[] = VERSION_DATA.map((v) => ({
    version: v.version,
    date: v.date,
    title: v.title,
    changes: v.changes,
    isLatest: v.status === "latest",
    isUpcoming: v.status === "coming-soon",
    isRead: versionsRead.has(v.version),
  }));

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
    const interval = window.setInterval(() => void refresh(), 30 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [refresh]);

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
      saveVersionsRead(next);
      return next;
    });
  }, []);

  const unread = releases.filter((r) => r.isNew).length + versions.filter((v) => !v.isRead).length;

  return (
    <NotificationContext.Provider
      value={{ releases, versions, loading, markReleaseSeen, markVersionSeen, markAllRead, unread, refresh }}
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
