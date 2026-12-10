/**
 * Recommendations built only from what the listener actually did: liked songs
 * and listening history, expanded with the catalog. Nothing is hardcoded and
 * nothing is invented — when there is no history the list stays empty.
 */
import { searchTracks } from "./api";
import type { Track } from "../types";

const MIX_KEY = "chaosbit:curated-mix:v1";
const PICKS_KEY = "chaosbit:quick-picks:v1";

function dayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

/** Small deterministic seed so the daily mix is stable within one day. */
function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seedArtists(liked: Track[], history: Track[]): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const t of [...history.slice(0, 12), ...liked]) {
    const key = t.artist.toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    names.push(t.artist);
    if (names.length >= 4) break;
  }
  return names;
}

async function expand(seeds: string[], exclude: Set<string>, limit: number): Promise<Track[]> {
  const out: Track[] = [];
  const seen = new Set(exclude);
  for (const artist of seeds) {
    if (out.length >= limit) break;
    try {
      const tracks = await searchTracks(artist, 12);
      for (const t of tracks) {
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        out.push(t);
        if (out.length >= limit) break;
      }
    } catch {
      /* skip a seed that failed */
    }
  }
  return out;
}

function readCache(key: string, stamp: string): Track[] | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { stamp: string; tracks: Track[] };
    if (parsed.stamp !== stamp || !Array.isArray(parsed.tracks)) return null;
    return parsed.tracks;
  } catch {
    return null;
  }
}

function writeCache(key: string, stamp: string, tracks: Track[]) {
  try {
    localStorage.setItem(key, JSON.stringify({ stamp, tracks }));
  } catch {
    /* quota */
  }
}

/** A mix of liked songs, history and new catalog picks. Rebuilt once a day. */
export type TimeBand = "morning" | "evening" | "night";

export function timeBandForHour(hour: number): TimeBand {
  if (hour >= 5 && hour < 11) return "morning";
  if (hour >= 17 && hour < 22) return "evening";
  return "night";
}

export async function curatedMix(liked: Track[], history: Track[], size = 20, salt = ""): Promise<Track[]> {
  if (!liked.length && !history.length) return [];
  const stamp = salt ? `${dayKey()}:${salt}` : dayKey();
  const cached = readCache(MIX_KEY, stamp);
  if (cached) return cached.slice(0, size);

  const seeds = seedArtists(liked, history);
  const base = [...liked, ...history.filter((h) => !liked.some((l) => l.id === h.id))];
  const fresh = await expand(seeds, new Set(base.map((t) => t.id)), Math.max(6, size - base.length));
  const pool = [...base, ...fresh];
  const random = seededRandom(hash(stamp + seeds.join("|")));
  const shuffled = pool
    .map((t) => ({ t, k: random() }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.t)
    .slice(0, size);
  if (shuffled.length) writeCache(MIX_KEY, stamp, shuffled);
  return shuffled;
}

/** Short recommendation row. Rebuilt whenever the library changes. */
export async function quickPicks(liked: Track[], history: Track[], size = 8): Promise<Track[]> {
  if (!liked.length && !history.length) return [];
  const stamp = `${liked.length}:${history.length}:${liked[0]?.id ?? ""}:${history[0]?.id ?? ""}`;
  const cached = readCache(PICKS_KEY, stamp);
  if (cached) return cached.slice(0, size);

  const seeds = seedArtists(liked, history);
  const exclude = new Set([...liked, ...history].map((t) => t.id));
  const fresh = await expand(seeds, exclude, size);
  if (fresh.length) writeCache(PICKS_KEY, stamp, fresh);
  return fresh;
}

export interface MoodMix {
  id: string;
  kind: "artist" | "genre";
  label: string;
  tracks: Track[];
  whyKey: string;
}

const ARTIST_MIX_KEY = "chaosbit:mix:artist:v1";
const GENRE_MIX_KEY = "chaosbit:mix:genre:v1";
const TOD_MIX_KEY = "chaosbit:mix:tod:v1";

function dedupeTracksById(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const t of tracks) {
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    out.push(t);
  }
  return out;
}

async function buildArtistMix(artist: string, liked: Track[], history: Track[], size: number): Promise<Track[]> {
  const stamp = `${dayKey()}:artist:${artist}`;
  const cached = readCache(ARTIST_MIX_KEY, stamp);
  if (cached) return cached.slice(0, size);

  const base = dedupeTracksById([...liked.filter((t) => t.artist === artist), ...history.filter((t) => t.artist === artist)]);
  const fresh = await expand([artist], new Set(base.map((t) => t.id)), Math.max(6, size - base.length));
  const pool = [...base, ...fresh];
  if (!pool.length) return [];
  const random = seededRandom(hash(stamp));
  const shuffled = pool
    .map((t) => ({ t, k: random() }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.t)
    .slice(0, size);
  if (shuffled.length) writeCache(ARTIST_MIX_KEY, stamp, shuffled);
  return shuffled;
}

async function buildGenreMix(genre: string, liked: Track[], history: Track[], size: number): Promise<Track[]> {
  const stamp = `${dayKey()}:genre:${genre}`;
  const cached = readCache(GENRE_MIX_KEY, stamp);
  if (cached) return cached.slice(0, size);

  const source = [...liked, ...history].filter((t) => {
    const g = (t.genre || t.origin?.scene || "").toLowerCase();
    return g === genre.toLowerCase();
  });
  const base = dedupeTracksById(source);
  const seeds = seedArtists(base, base);
  const fresh = await expand(seeds.length ? seeds : [], new Set(base.map((t) => t.id)), Math.max(6, size - base.length));
  const pool = [...base, ...fresh];
  if (!pool.length) return [];
  const random = seededRandom(hash(stamp));
  const shuffled = pool
    .map((t) => ({ t, k: random() }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.t)
    .slice(0, size);
  if (shuffled.length) writeCache(GENRE_MIX_KEY, stamp, shuffled);
  return shuffled;
}

export async function timeOfDayMix(
  liked: Track[],
  history: Track[],
  playLog: { id: string; at: number; artist: string }[],
  band: TimeBand,
  size = 20
): Promise<{ tracks: Track[]; fallback: boolean }> {
  const recentIds = new Set(playLog.filter((e) => timeBandForHour(new Date(e.at).getHours()) === band).map((e) => e.id));
  const bandHistory = history.filter((t) => recentIds.has(t.id));
  if (!bandHistory.length) {
    const tracks = await curatedMix(liked, history, size);
    return { tracks, fallback: true };
  }
  const stamp = `${dayKey()}:tod:${band}`;
  const cached = readCache(TOD_MIX_KEY, stamp);
  if (cached) return { tracks: cached.slice(0, size), fallback: false };
  const tracks = await curatedMix(liked, bandHistory, size, band);
  if (tracks.length) writeCache(TOD_MIX_KEY, stamp, tracks);
  return { tracks, fallback: false };
}

export async function moodMixes(
  liked: Track[],
  history: Track[],
  playLog: { id: string; at: number; title: string; artist: string; duration: number }[],
  size = 16
): Promise<MoodMix[]> {
  const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const recent = playLog.filter((e) => e.at >= cutoff);
  if (!recent.length) return [];

  const byId = new Map<string, Track>();
  for (const t of [...history, ...liked]) byId.set(t.id, t);
  const recentTracks = recent.map((e) => byId.get(e.id)).filter((t): t is Track => !!t);

  const artistCounts = new Map<string, number>();
  for (const e of recent) artistCounts.set(e.artist, (artistCounts.get(e.artist) ?? 0) + 1);
  const topArtists = [...artistCounts.entries()]
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([a]) => a);

  const genreCounts = new Map<string, number>();
  for (const t of recentTracks) {
    const g = (t.genre || t.origin?.scene || "").trim();
    if (!g) continue;
    genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
  }
  const topGenres = [...genreCounts.entries()]
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 1)
    .map(([g]) => g);

  const mixes: MoodMix[] = [];
  for (const artist of topArtists) {
    const tracks = await buildArtistMix(artist, liked, history, size);
    if (tracks.length) mixes.push({ id: `artist:${artist}`, kind: "artist", label: artist, tracks, whyKey: "mix.why.moreFromArtist" });
  }
  for (const genre of topGenres) {
    const tracks = await buildGenreMix(genre, liked, history, size);
    if (tracks.length) mixes.push({ id: `genre:${genre}`, kind: "genre", label: genre, tracks, whyKey: "mix.why.genreStreak" });
  }
  return mixes.slice(0, 3);
}
