import type { LyricLine, Track } from "../types";

interface LrclibResult {
  id?: number;
  trackName?: string;
  artistName?: string;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
  instrumental?: boolean;
}

const memory = new Map<string, LyricLine[] | null>();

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

export async function fetchLyrics(track: Track): Promise<LyricLine[] | null> {
  const key = `${track.title}::${track.artist}`.toLowerCase();
  if (memory.has(key)) return memory.get(key)!;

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
        return null;
      }
      if (data.syncedLyrics) {
        const lines = parseLrc(data.syncedLyrics);
        if (lines.length) {
          memory.set(key, lines);
          return lines;
        }
      }
      if (data.plainLyrics) {
        const lines = fromPlain(data.plainLyrics, track.duration);
        memory.set(key, lines);
        return lines;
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
        const lines = fromPlain(data.lyrics, track.duration);
        memory.set(key, lines);
        return lines;
      }
    }
  } catch {
    /* ignore */
  }

  memory.set(key, null);
  return null;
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
