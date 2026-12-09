import type { Track } from "../types";

/**
 * Full-length audio resolution through Piped.
 *
 * Piped already solves YouTube's cipher server-side, so this module only asks
 * an instance for the audio-only streams of a video and picks the best one.
 * No extraction, no signatures, no tokens: just the documented endpoints
 *   GET {instance}/search?q=…&filter=music_songs   → find the video id
 *   GET {instance}/streams/{videoId}               → audio streams + duration
 *
 * Primary instance, then the fallback instance, then one more round with
 * backoff. A track's stream is remembered for twenty minutes so seeking and
 * replaying do not resolve again.
 */

const INSTANCE_KEY = "chaosbit:piped:instance";
const VIDEO_CACHE_KEY = "chaosbit:piped:videos:v1";
const REQUEST_TIMEOUT_MS = 9000;
const STREAM_TTL_MS = 20 * 60 * 1000;
const BACKOFF_MS = [0, 700];

/** Primary, fallback, then a spare. The first is configurable in code only. */
export const PIPED_INSTANCES = [
  "https://pipedapi.ducks.party",
  "https://api.piped.private.coffee",
];

export interface TrackStream {
  /** Audio-only stream URL, full length (never a preview clip). */
  url: string;
  videoId: string;
  duration: number;
  bitrate: number;
  mimeType: string;
  instance: string;
}

export function pipedInstances(): string[] {
  let saved = "";
  try {
    saved = localStorage.getItem(INSTANCE_KEY) ?? "";
  } catch {
    /* storage blocked */
  }
  const list = saved ? [saved, ...PIPED_INSTANCES] : [...PIPED_INSTANCES];
  return [...new Set(list.map((i) => i.replace(/\/+$/, "")).filter(Boolean))];
}

export function setPipedInstance(url: string) {
  try {
    localStorage.setItem(INSTANCE_KEY, url.trim().replace(/\/+$/, ""));
  } catch {
    /* ignore */
  }
  streamCache.clear();
}

const streamCache = new Map<string, { stream: TrackStream; at: number }>();

function fingerprint(track: Pick<Track, "title" | "artist">): string {
  return `${track.artist} ${track.title}`.toLowerCase().replace(/\s+/g, " ").trim();
}

function readVideoCache(): Record<string, { id: string; at: number }> {
  try {
    return JSON.parse(localStorage.getItem(VIDEO_CACHE_KEY) ?? "{}") as Record<string, { id: string; at: number }>;
  } catch {
    return {};
  }
}

function saveVideoId(track: Pick<Track, "title" | "artist">, id: string) {
  try {
    const map = readVideoCache();
    map[fingerprint(track)] = { id, at: Date.now() };
    const entries = Object.entries(map)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, 200);
    localStorage.setItem(VIDEO_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    /* quota — the id is still used for this session */
  }
}

function cachedVideoId(track: Pick<Track, "title" | "artist">): string | null {
  const hit = readVideoCache()[fingerprint(track)];
  if (!hit) return null;
  if (Date.now() - hit.at > 30 * 24 * 60 * 60 * 1000) return null;
  return hit.id;
}

async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Instance answered ${res.status}`);
    return (await res.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

interface PipedSearchItem {
  url?: string;
  title?: string;
  uploaderName?: string;
  duration?: number;
  type?: string;
}

interface PipedAudioStream {
  url?: string;
  bitrate?: number;
  mimeType?: string;
  codec?: string;
  audioTrackId?: string | null;
}

interface PipedStreamsResponse {
  audioStreams?: PipedAudioStream[];
  duration?: number;
  title?: string;
  error?: string;
  message?: string;
}

const VIDEO_ID = /[?&]v=([A-Za-z0-9_-]{11})/;

/** Search one instance for the best matching music video. */
async function searchVideoId(instance: string, track: Track): Promise<string | null> {
  const q = `${track.artist} ${track.title}`.trim();
  const url = `${instance}/search?q=${encodeURIComponent(q)}&filter=music_songs`;
  const data = (await fetchJson(url)) as { items?: PipedSearchItem[] };
  const items = (data.items ?? []).filter((i) => (i.type ? i.type === "stream" : true));
  if (!items.length) return null;

  // Prefer a result that carries both the artist and the title.
  const wanted = fingerprint(track);
  const scored = items
    .map((item) => {
      const title = (item.title ?? "").toLowerCase();
      const uploader = (item.uploaderName ?? "").toLowerCase();
      let score = 0;
      if (title.includes(track.title.toLowerCase().slice(0, 18))) score += 2;
      if (uploader && wanted.includes(uploader)) score += 2;
      if (track.duration && item.duration) {
        const diff = Math.abs(item.duration - track.duration);
        if (diff <= 4) score += 3;
        else if (diff <= 15) score += 1;
      }
      return { item, score };
    })
    .sort((a, b) => b.score - a.score);

  for (const { item } of scored) {
    const match = VIDEO_ID.exec(item.url ?? "");
    if (match) return match[1];
  }
  return null;
}

/** The highest-quality audio-only stream for one video on one instance. */
async function streamFromInstance(instance: string, videoId: string): Promise<TrackStream> {
  const data = (await fetchJson(`${instance}/streams/${videoId}`)) as PipedStreamsResponse;
  if (data.error || data.message) throw new Error(data.message || data.error || "Instance refused the stream");
  const audioOnly = (data.audioStreams ?? []).filter(
    (s) => !!s.url && (s.mimeType ?? "").startsWith("audio/")
  );
  if (!audioOnly.length) throw new Error("No audio-only stream was returned");
  audioOnly.sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
  const best = audioOnly[0];
  return {
    url: best.url as string,
    videoId,
    duration: data.duration ?? 0,
    bitrate: best.bitrate ?? 0,
    mimeType: best.mimeType ?? "audio/webm",
    instance,
  };
}

/**
 * Resolve a full-length audio stream. Tries the primary instance, the fallback,
 * then one more round after a short wait. Throws with a readable message when
 * every instance refuses.
 */
export async function resolveTrackStream(track: Track, force = false): Promise<TrackStream> {
  const key = track.id;
  const hit = streamCache.get(key);
  if (!force && hit && Date.now() - hit.at < STREAM_TTL_MS) return hit.stream;

  const instances = pipedInstances();
  const videoId = cachedVideoId(track) ?? null;
  let lastError: unknown = null;

  for (let round = 0; round < BACKOFF_MS.length; round += 1) {
    if (round > 0) await new Promise((r) => setTimeout(r, BACKOFF_MS[round]));
    for (const instance of instances) {
      try {
        const id = videoId ?? (await searchVideoId(instance, track));
        if (!id) throw new Error("No matching song was found");
        if (!videoId) saveVideoId(track, id);
        const stream = await streamFromInstance(instance, id);
        streamCache.set(key, { stream, at: Date.now() });
        return stream;
      } catch (err) {
        lastError = err;
      }
    }
  }
  const detail = lastError instanceof Error ? lastError.message : "";
  throw new Error(detail ? `No playable stream (${detail})` : "No playable stream");
}

/** Drop a remembered stream so the next play resolves again (used by Retry). */
export function clearStreamCache(trackId?: string) {
  if (trackId) streamCache.delete(trackId);
  else streamCache.clear();
}
