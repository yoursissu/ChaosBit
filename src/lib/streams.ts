import type { Track } from "../types";

/**
 * Full-length audio resolution through Piped.
 */

const INSTANCE_KEY = "chaosbit:piped:instance";
const VIDEO_CACHE_KEY = "chaosbit:piped:videos:v1";
const HEALTH_CACHE_KEY = "chaosbit:piped:health:v1";
const REQUEST_TIMEOUT_MS = 15000;
const STREAM_TTL_MS = 20 * 60 * 1000;
const BACKOFF_MS = [0, 500, 1500];
const HEALTH_TTL_MS = 5 * 60 * 1000;
const HEALTH_TIMEOUT_MS = 3000;

/** Well-known public Piped instances (official list). */
export const PIPED_INSTANCES = [
  "https://pipedapi.kavin.rocks",
  "https://pipedapi.leptons.xyz",
  "https://pipedapi.nosebs.ru",
  "https://pipedapi-libre.kavin.rocks",
  "https://piped-api.privacy.com.de",
  "https://pipedapi.adminforge.de",
  "https://api.piped.yt",
  "https://pipedapi.drgns.space",
  "https://pipedapi.owo.si",
  "https://pipedapi.ducks.party",
  "https://piped-api.codespace.cz",
  "https://pipedapi.reallyaweso.me",
  "https://api.piped.private.coffee",
  "https://pipedapi.darkness.services",
  "https://pipedapi.orangenet.cc",
];

export interface TrackStream {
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
    /* quota */
  }
}

function deleteVideoId(track: Pick<Track, "title" | "artist">) {
  try {
    const map = readVideoCache();
    delete map[fingerprint(track)];
    localStorage.setItem(VIDEO_CACHE_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

function cachedVideoId(track: Pick<Track, "title" | "artist">): string | null {
  const hit = readVideoCache()[fingerprint(track)];
  if (!hit) return null;
  if (Date.now() - hit.at > 30 * 24 * 60 * 60 * 1000) return null;
  return hit.id;
}

async function fetchJson(url: string, timeout = REQUEST_TIMEOUT_MS): Promise<{ status: number; data: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
    });
    const text = await res.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    if (!res.ok) throw new Error(`Instance answered ${res.status}`);
    return { status: res.status, data };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") throw new Error("Request timed out");
    throw err;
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
}

interface PipedStreamsResponse {
  audioStreams?: PipedAudioStream[];
  duration?: number;
  title?: string;
  error?: string;
  message?: string;
}

const VIDEO_ID = /[?&]v=([A-Za-z0-9_-]{11})/;

function diag(stage: string, detail: Record<string, unknown>) {
  const line = `[streams] ${stage}: ${JSON.stringify(detail)}`;
  console.info(line);
  try {
    localStorage.setItem("chaosbit:playback:diag", JSON.stringify({ stage, detail, at: Date.now() }));
  } catch {
    /* ignore */
  }
}

export function getLastPlaybackDiagnostic(): { stage: string; detail: Record<string, unknown>; at: number } | null {
  try {
    const raw = localStorage.getItem("chaosbit:playback:diag");
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function healthCheckInstance(instance: string): Promise<{ ok: boolean; ms: number }> {
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);
  try {
    await fetch(instance, { method: "GET", mode: "no-cors", signal: controller.signal, cache: "no-store" });
    clearTimeout(timer);
    return { ok: true, ms: Date.now() - start };
  } catch {
    clearTimeout(timer);
    return { ok: false, ms: Date.now() - start };
  }
}

function readHealthCache(): Record<string, { ok: boolean; ms: number; at: number }> {
  try {
    return JSON.parse(localStorage.getItem(HEALTH_CACHE_KEY) ?? "{}") as Record<string, { ok: boolean; ms: number; at: number }>;
  } catch {
    return {};
  }
}

function writeHealthCache(map: Record<string, { ok: boolean; ms: number; at: number }>) {
  try {
    localStorage.setItem(HEALTH_CACHE_KEY, JSON.stringify(map));
  } catch {
    /* ignore */
  }
}

async function rankedInstances(): Promise<string[]> {
  const instances = pipedInstances();
  const cache = readHealthCache();
  const now = Date.now();
  const needsCheck: string[] = [];
  const result: { instance: string; ok: boolean; ms: number }[] = [];
  for (const inst of instances) {
    const hit = cache[inst];
    if (hit && now - hit.at < HEALTH_TTL_MS) {
      result.push({ instance: inst, ok: hit.ok, ms: hit.ms });
    } else {
      needsCheck.push(inst);
    }
  }
  if (needsCheck.length) {
    const checks = await Promise.all(
      needsCheck.map(async (inst) => {
        const r = await healthCheckInstance(inst);
        return { instance: inst, ok: r.ok, ms: r.ms };
      })
    );
    for (const c of checks) {
      result.push(c);
      cache[c.instance] = { ok: c.ok, ms: c.ms, at: now };
    }
    writeHealthCache(cache);
  }
  const healthy = result.filter((r) => r.ok).sort((a, b) => a.ms - b.ms).map((r) => r.instance);
  const unhealthy = result.filter((r) => !r.ok).map((r) => r.instance);
  return [...healthy, ...unhealthy];
}

async function searchVideoId(instance: string, track: Track): Promise<string | null> {
  const q = `${track.artist} ${track.title}`.trim();
  const url = `${instance}/search?q=${encodeURIComponent(q)}&filter=music_songs`;
  const { data } = await fetchJson(url);
  const items = ((data as { items?: PipedSearchItem[] })?.items ?? []).filter((i) =>
    i.type ? i.type === "stream" : true
  );
  diag("search", { instance, status: 200, count: items.length, q });

  if (!items.length) return null;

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
        // reject obvious previews
        if (item.duration < 30 && track.duration >= 60) score -= 5;
      }
      return { item, score };
    })
    .sort((a, b) => b.score - a.score);

  for (const { item } of scored) {
    const match = VIDEO_ID.exec(item.url ?? "");
    if (match) {
      diag("search-pick", { instance, videoId: match[1], title: item.title, duration: item.duration });
      return match[1];
    }
  }
  return null;
}

async function streamFromInstance(instance: string, videoId: string, track: Track): Promise<TrackStream> {
  const { data } = await fetchJson(`${instance}/streams/${videoId}`);
  const d = data as PipedStreamsResponse;
  if (d?.error || d?.message) throw new Error(d.message || d.error || "Instance refused the stream");
  const audioOnly = (d.audioStreams ?? []).filter(
    (s) => !!s.url && (s.mimeType ?? "").startsWith("audio/")
  );
  diag("streams", { instance, videoId, audioCount: audioOnly.length, duration: d.duration });

  if (!audioOnly.length) throw new Error("No audio-only stream was returned");

  const duration = d.duration ?? 0;
  if (duration < 60) throw new Error(`Stream too short (${duration}s) — looks like a preview`);
  if (track.duration && track.duration >= 60) {
    const diff = Math.abs(duration - track.duration);
    if (diff > Math.max(15, track.duration * 0.2)) {
      throw new Error(`Duration mismatch — got ${duration}s, expected ~${track.duration}s`);
    }
  }

  audioOnly.sort((a, b) => (b.bitrate ?? 0) - (a.bitrate ?? 0));
  const best = audioOnly[0];
  const stream: TrackStream = {
    url: best.url as string,
    videoId,
    duration: duration || track.duration,
    bitrate: best.bitrate ?? 0,
    mimeType: best.mimeType ?? "audio/webm",
    instance,
  };
  diag("stream-chosen", { instance, host: new URL(stream.url).host, duration: stream.duration, bitrate: stream.bitrate });
  return stream;
}

export async function resolveTrackStream(track: Track, force = false): Promise<TrackStream> {
  const key = track.id;
  const hit = streamCache.get(key);
  if (!force && hit && Date.now() - hit.at < STREAM_TTL_MS) {
    diag("cache-hit", { trackId: track.id, ageMs: Date.now() - hit.at });
    return hit.stream;
  }

  const instances = await rankedInstances();
  const cachedId = force ? null : cachedVideoId(track);
  let videoId: string | null = cachedId;
  let lastError: unknown = null;

  for (let round = 0; round < BACKOFF_MS.length; round += 1) {
    if (round > 0) {
      await new Promise((r) => setTimeout(r, BACKOFF_MS[round]));
      videoId = null; // force re-search on later rounds
    }
    for (const instance of instances) {
      try {
        const id = videoId ?? (await searchVideoId(instance, track));
        if (!id) throw new Error("No matching song was found");
        if (!cachedId && !videoId) saveVideoId(track, id);
        const stream = await streamFromInstance(instance, id, track);
        streamCache.set(key, { stream, at: Date.now() });
        if (stream.duration && stream.duration >= 60) saveVideoId(track, id);
        diag("resolved", { instance, videoId: id, duration: stream.duration });
        return stream;
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        diag("instance-failed", { instance, error: msg });
        // if duration mismatch on a cached id, drop the cached id
        if (/Duration mismatch|too short/i.test(msg)) deleteVideoId(track);
      }
    }
  }
  const detail = lastError instanceof Error ? lastError.message : "";
  throw new Error(detail ? `No playable stream (${detail})` : "No playable stream");
}

export function clearStreamCache(trackId?: string) {
  if (trackId) streamCache.delete(trackId);
  else streamCache.clear();
}