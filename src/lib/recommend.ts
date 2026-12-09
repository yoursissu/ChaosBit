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
export async function curatedMix(liked: Track[], history: Track[], size = 20): Promise<Track[]> {
  if (!liked.length && !history.length) return [];
  const stamp = dayKey();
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
