import type { LyricLine, Track } from "../types";
import { getLyricsCache, saveLyricsCache, listLyricsCache } from "../lib/db";

interface LrclibResult {
  id?: number;
  trackName?: string;
  artistName?: string;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
  instrumental?: boolean;
}

export interface LyricsResult {
  lines: LyricLine[];
  /** False when the source had no timestamps — the lines are a plain text block. */
  synced: boolean;
  /** Highlight moment in seconds, only when the source sends one. */
  highlight: number | null;
}

const memory = new Map<string, LyricsResult | null>();

function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const raw of lrc.split("\n")) {
    const stamps = [...raw.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const text = raw.replace(/\[[^\]]*\]/g, "").trim();
    if (!text) continue;
    for (const s of stamps) {
      const min = parseInt(s[1], 10);
      const sec = parseInt(s[2], 10);
      const fracRaw = s[3] ?? "0";
      const frac = fracRaw.length === 3 ? parseInt(fracRaw, 10) / 1000 : parseInt(fracRaw, 10) / 100;
      lines.push({ time: min * 60 + sec + frac, text, words: [] });
    }
  }
  lines.sort((a, b) => a.time - b.time);
  // distribute words evenly across each line's duration for karaoke-style fill
  for (let i = 0; i < lines.length; i++) {
    const next = lines[i + 1]?.time ?? lines[i].time + 4;
    const span = Math.max(0.4, Math.min(next - lines[i].time, 8));
    const words = lines[i].text.split(/\s+/).filter(Boolean);
    const per = span / Math.max(1, words.length);
    lines[i].words = words.map((w, idx) => ({ text: w, time: lines[i].time + idx * per }));
  }
  return lines;
}

function fromPlain(text: string, duration: number): LyricLine[] {
  const rows = text.split("\n").map((t) => t.trim()).filter(Boolean);
  const per = Math.max(2.4, duration / Math.max(1, rows.length));
  return rows.map((text, i) => ({
    time: i * per,
    text,
    words: text.split(/\s+/).filter(Boolean).map((w, j) => ({ text: w, time: i * per + j * (per / Math.max(1, text.split(" ").length)) })),
  }));
}

export async function fetchLyrics(track: Track, liked = false): Promise<LyricsResult | null> {
  const key = track.id || `${track.title}::${track.artist}`.toLowerCase();
  if (memory.has(key)) return memory.get(key)!;

  try {
    const cached = await getLyricsCache(key);
    if (cached) {
      memory.set(key, cached.result ?? null);
      // refresh liked flag
      if (cached.liked !== liked) {
        cached.liked = liked;
        void saveLyricsCache({ ...cached, liked });
      }
      return cached.result ?? null;
    }
  } catch {
    /* ignore cache errors */
  }

  const params = new URLSearchParams({
    artist_name: track.artist,
    track_name: track.title.replace(/\s*\(.*?\)\s*/g, " ").trim(),
  });
  if (track.album) params.set("album_name", track.album);
  if (track.duration) params.set("duration", String(Math.round(track.duration)));

  try {
    const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
      headers: { Accept: "application/json" },
    });
    if (res.ok) {
      const data = (await res.json()) as LrclibResult;
      if (data.instrumental) {
        memory.set(key, null);
        void saveLyricsCache({ id: key, track, result: null, savedAt: Date.now(), liked });
        return null;
      }
      const highlight = readHighlight(data);
      if (data.syncedLyrics) {
        const lines = parseLrc(data.syncedLyrics);
        if (lines.length) {
          const result: LyricsResult = { lines, synced: true, highlight };
          memory.set(key, result);
          void saveLyricsCache({ id: key, track, result, savedAt: Date.now(), liked });
          return result;
        }
      }
      if (data.plainLyrics) {
        const result: LyricsResult = {
          lines: fromPlain(data.plainLyrics, track.duration),
          synced: false,
          highlight,
        };
        memory.set(key, result);
        void saveLyricsCache({ id: key, track, result, savedAt: Date.now(), liked });
        return result;
      }
    }
  } catch {
    /* fall through to lyrics.ovh */
  }

  try {
    const res = await fetch(
      `https://api.lyrics.ovh/v1/${encodeURIComponent(track.artist)}/${encodeURIComponent(track.title)}`
    );
    if (res.ok) {
      const data = (await res.json()) as { lyrics?: string };
      if (data.lyrics) {
        const result: LyricsResult = {
          lines: fromPlain(data.lyrics, track.duration),
          synced: false,
          highlight: null,
        };
        memory.set(key, result);
        void saveLyricsCache({ id: key, track, result, savedAt: Date.now(), liked });
        return result;
      }
    }
  } catch {
    /* ignore */
  }

  memory.set(key, null);
  void saveLyricsCache({ id: key, track, result: null, savedAt: Date.now(), liked });
  return null;
}

/**
 * A highlight moment is used only when the lyrics source sends one. The public
 * lyrics APIs do not, so this normally returns null and no marker is drawn.
 */
function readHighlight(data: LrclibResult): number | null {
  const raw = (data as LrclibResult & { highlight?: number; chorusTime?: number }).highlight ??
    (data as LrclibResult & { chorusTime?: number }).chorusTime;
  return typeof raw === "number" && Number.isFinite(raw) && raw >= 0 ? raw : null;
}

/** Shifts every line by the offset (positive seconds = lyrics appear later). */
export function offsetLines(lines: LyricLine[], offset: number): LyricLine[] {
  if (!offset) return lines;
  return lines.map((line) => ({
    ...line,
    time: Math.max(0, line.time + offset),
    words: line.words.map((w) => ({ ...w, time: Math.max(0, w.time + offset) })),
  }));
}

export async function searchCachedLyrics(phrase: string): Promise<{ track: Track; line: string }[]> {
  const q = phrase.trim().toLowerCase();
  if (q.length < 2) return [];
  const records = await listLyricsCache();
  const out: { track: Track; line: string }[] = [];
  for (const r of records) {
    const lines: LyricLine[] = r.result?.lines ?? [];
    const match = lines.find((l) => l.text.toLowerCase().includes(q));
    if (match && r.track) {
      out.push({ track: r.track, line: match.text });
    }
  }
  return out;
}

export function activeLyricIndex(lines: LyricLine[], time: number): number {
  if (!lines.length) return -1;
  let lo = 0, hi = lines.length - 1, ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].time <= time) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}
