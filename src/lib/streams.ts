import type { Track, Quality } from "../types";

const REQUEST_TIMEOUT_MS = 9000;
const STREAM_TTL_MS = 20 * 60 * 1000;
const HEALTH_COOLDOWN_MS = 5 * 60 * 1000;
const INSTANCE_LIST_TTL_MS = 24 * 60 * 60 * 1000;
const STREAM_PROBE_TIMEOUT_MS = 2500;
const PROBE_DEADLINE_MS = 2500;
const SEARCH_TIMEOUT_MS = 7000;
const LIST_BUDGET_MS = 1200;
const RACE_WIDTH = 3;
const STREAM_CACHE_KEY = "chaosbit:streams:v2";
const PERSISTED_STREAMS = 40;

const CUSTOM_INSTANCE_KEY = "chaosbit:piped:custom";
const VIDEO_CACHE_KEY = "chaosbit:piped:videos:v1";
const HEALTH_CACHE_KEY = "chaosbit:piped:health:v2";
const PIPED_LIST_KEY = "chaosbit:piped:instances:v1";
const INVIDIOUS_LIST_KEY = "chaosbit:invidious:instances:v1";
const RESOLVE_DIAG_KEY = "chaosbit:playback:resolve-diag:v2";
const RESOLVE_DIAG_HISTORY_KEY = "chaosbit:playback:resolve-diag-history:v1";
const HEALTH_EVENTS_KEY = "chaosbit:stream-health:events:v1";
const LAST_VIDEO_KEY = "chaosbit:piped:last-video";
const ROTATION_KEY = "chaosbit:piped:rotation";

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
  itag?: number;
  mimeType: string;
  instance: string;
  source: "piped" | "invidious";
}

export interface ResolveAttempt {
  stage: string;
  instance: string;
  status?: number;
  error?: string;
  ok: boolean;
  at: number;
  ms?: number;
}

export interface ResolveDiagnostic {
  trackId: string;
  title: string;
  artist: string;
  startedAt: number;
  finishedAt: number;
  source: "piped" | "invidious" | "none";
  quality?: Quality;
  itag?: number;
  mimeType?: string;
  bitrate?: number;
  videoId?: string;
  streamUrl?: string;
  attempts: ResolveAttempt[];
  error?: string;
}

export interface StageHealth {
  ok: boolean | null;
  at: number;
  ms?: number;
  status?: number;
  error?: string;
}

export interface InstanceHealth {
  search: StageHealth;
  streams: StageHealth;
  cooldownUntil: number;
  lastGood: number;
}

export interface InstanceStatus {
  instance: string;
  source: "piped" | "invidious";
  health: InstanceHealth;
}

function normalizeUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

function fingerprint(track: Pick<Track, "title" | "artist">): string {
  return `${track.artist} ${track.title}`.toLowerCase().replace(/\s+/g, " ").trim();
}

// ---------- instance lists ----------

function readCachedList(key: string): string[] | null {
  const cached = readJson<{ at: number; list: string[] } | null>(key, null);
  if (!cached) return null;
  if (Date.now() - cached.at > INSTANCE_LIST_TTL_MS) return null;
  return cached.list;
}

function cacheList(key: string, list: string[]): void {
  writeJson(key, { at: Date.now(), list });
}

async function fetchPipedInstanceList(): Promise<string[]> {
  const cached = readCachedList(PIPED_LIST_KEY);
  if (cached && cached.length) return cached;
  try {
    const res = await fetch("https://raw.githubusercontent.com/TeamPiped/documentation/main/content/docs/public-instances/index.md", {
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const urls = Array.from(text.matchAll(/https?:\/\/[^\s)"']+/g))
      .map((m) => normalizeUrl(m[0]))
      .filter((u) => /piped/i.test(u) && /(api|pipedapi|piped-api)/i.test(u));
    const list = [...new Set(urls)];
    if (list.length) {
      cacheList(PIPED_LIST_KEY, list);
      return list;
    }
    throw new Error("No Piped instances parsed");
  } catch {
    return [];
  }
}

async function fetchInvidiousInstanceList(): Promise<string[]> {
  const cached = readCachedList(INVIDIOUS_LIST_KEY);
  if (cached && cached.length) return cached;
  try {
    const res = await fetch("https://api.invidious.io/instances.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as Array<[string, any]>;
    const list = data
      .filter(([, info]) => {
        if (!info || !info.api) return false;
        const monitor = info.monitor || {};
        if (monitor.down) return false;
        const uptime = typeof monitor.uptime === "number" ? monitor.uptime : 0;
        if (uptime < 95) return false;
        return true;
      })
      .map(([, info]) => normalizeUrl(info.uri || ""))
      .filter(Boolean);
    const unique = [...new Set(list)];
    if (unique.length) {
      cacheList(INVIDIOUS_LIST_KEY, unique);
      return unique;
    }
    return [];
  } catch {
    return [];
  }
}

export function getCustomPipedInstance(): string {
  try {
    return normalizeUrl(localStorage.getItem(CUSTOM_INSTANCE_KEY) ?? "");
  } catch {
    return "";
  }
}

export function setCustomPipedInstance(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) {
    try {
      localStorage.removeItem(CUSTOM_INSTANCE_KEY);
    } catch {
      /* ignore */
    }
    return true;
  }
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    localStorage.setItem(CUSTOM_INSTANCE_KEY, normalizeUrl(trimmed));
  } catch {
    /* ignore */
  }
  return true;
}

export function pipedInstances(): string[] {
  const custom = getCustomPipedInstance();
  const cachedLive = readCachedList(PIPED_LIST_KEY);
  const base = cachedLive && cachedLive.length ? cachedLive : PIPED_INSTANCES;
  const list = custom ? [custom, ...base] : [...base];
  // Always keep bundled instances available as fallback.
  list.push(...PIPED_INSTANCES);
  return [...new Set(list.map(normalizeUrl).filter(Boolean))];
}

function invidiousInstancesSync(): string[] {
  const cached = readCachedList(INVIDIOUS_LIST_KEY);
  return cached && cached.length ? cached : [];
}

async function withBudget<T>(promise: Promise<T>, fallback: T, ms = LIST_BUDGET_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  try {
    return await Promise.race([promise, deadline]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function getPipedInstanceList(): Promise<string[]> {
  const live = await withBudget(fetchPipedInstanceList(), [] as string[]);
  const custom = getCustomPipedInstance();
  const base = live.length ? live : PIPED_INSTANCES;
  const list = custom ? [custom, ...base, ...PIPED_INSTANCES] : [...base, ...PIPED_INSTANCES];
  return [...new Set(list.map(normalizeUrl).filter(Boolean))];
}

export async function getInvidiousInstanceList(): Promise<string[]> {
  const live = await withBudget(fetchInvidiousInstanceList(), [] as string[]);
  return [...new Set(live.map(normalizeUrl).filter(Boolean))];
}

// ---------- health store ----------

function defaultHealth(): InstanceHealth {
  return {
    search: { ok: null, at: 0 },
    streams: { ok: null, at: 0 },
    cooldownUntil: 0,
    lastGood: 0,
  };
}

function readHealthStore(): Record<string, InstanceHealth> {
  return readJson<Record<string, InstanceHealth>>(HEALTH_CACHE_KEY, {});
}

function writeHealthStore(store: Record<string, InstanceHealth>): void {
  writeJson(HEALTH_CACHE_KEY, store);
}

function getHealth(instance: string): InstanceHealth {
  const store = readHealthStore();
  return store[instance] || defaultHealth();
}

function setHealth(instance: string, stage: "search" | "streams", ok: boolean, detail: { status?: number; error?: string; ms?: number }): void {
  const store = readHealthStore();
  const current = store[instance] || defaultHealth();
  const now = Date.now();
  const stageHealth: StageHealth = {
    ok,
    at: now,
    status: detail.status,
    error: detail.error,
    ms: detail.ms,
  };
  if (stage === "search") current.search = stageHealth;
  else current.streams = stageHealth;
  // Record a rolling health event.
  try {
    const events = readJson<{ host: string; time: number; ok: boolean; stage: string; error?: string }[]>(HEALTH_EVENTS_KEY, []);
    events.unshift({ host: instance, time: now, ok, stage, error: detail.error });
    writeJson(HEALTH_EVENTS_KEY, events.slice(0, 50));
  } catch {
    /* ignore */
  }
  if (!ok) {
    current.cooldownUntil = now + HEALTH_COOLDOWN_MS;
  } else {
    current.cooldownUntil = 0;
    current.lastGood = now;
  }
  store[instance] = current;
  writeHealthStore(store);
}

export function clearInstanceHealth(): void {
  try {
    localStorage.removeItem(HEALTH_CACHE_KEY);
  } catch {
    /* ignore */
  }
}

export function getHealthEvents(): { host: string; time: number; ok: boolean; stage: string; error?: string }[] {
  return readJson<{ host: string; time: number; ok: boolean; stage: string; error?: string }[]>(HEALTH_EVENTS_KEY, []);
}

export async function checkAllHosts(): Promise<void> {
  const statuses = getInstanceHealth();
  await Promise.all(
    statuses.map(async ({ instance, source }) => {
      const started = Date.now();
      const url =
        source === "piped"
          ? `${instance}/search?q=test&filter=music_songs`
          : `${instance}/api/v1/search?q=test&type=video`;
      try {
        const res = await fetch(url, { cache: "no-store" });
        setHealth(instance, "search", res.ok, { status: res.status, ms: Date.now() - started });
      } catch (err) {
        setHealth(instance, "search", false, { error: String(err), ms: Date.now() - started });
      }
    })
  );
}

export function getInstanceHealth(): InstanceStatus[] {
  const store = readHealthStore();
  const piped = pipedInstances();
  const inv = invidiousInstancesSync();
  const result: InstanceStatus[] = [];
  for (const instance of piped) {
    result.push({ instance, source: "piped", health: store[instance] || defaultHealth() });
  }
  for (const instance of inv) {
    result.push({ instance, source: "invidious", health: store[instance] || defaultHealth() });
  }
  return result;
}

function isInCooldown(instance: string): boolean {
  const health = getHealth(instance);
  return health.cooldownUntil > Date.now();
}

function sortInstances(list: string[], stage: "search" | "streams"): string[] {
  const now = Date.now();
  const sorted = [...list].sort((a, b) => {
    const ha = getHealth(a);
    const hb = getHealth(b);
    const aCool = ha.cooldownUntil > now;
    const bCool = hb.cooldownUntil > now;
    const aOk = !aCool && ha[stage].ok !== false;
    const bOk = !bCool && hb[stage].ok !== false;
    if (aOk !== bOk) return aOk ? -1 : 1;
    return (hb.lastGood || 0) - (ha.lastGood || 0);
  });
  // Rotate start between taps.
  let rotation = 0;
  try {
    rotation = parseInt(localStorage.getItem(ROTATION_KEY) ?? "0", 10) || 0;
  } catch {
    rotation = 0;
  }
  if (sorted.length) {
    const offset = rotation % sorted.length;
    return [...sorted.slice(offset), ...sorted.slice(0, offset)];
  }
  return sorted;
}

function bumpRotation(): void {
  try {
    const current = parseInt(localStorage.getItem(ROTATION_KEY) ?? "0", 10) || 0;
    localStorage.setItem(ROTATION_KEY, String(current + 1));
  } catch {
    /* ignore */
  }
}

// ---------- video cache ----------

function readVideoCache(): Record<string, { id: string; at: number }> {
  return readJson<Record<string, { id: string; at: number }>>(VIDEO_CACHE_KEY, {});
}

function saveVideoId(track: Pick<Track, "title" | "artist">, id: string): void {
  try {
    const map = readVideoCache();
    map[fingerprint(track)] = { id, at: Date.now() };
    const entries = Object.entries(map)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, 200);
    writeJson(VIDEO_CACHE_KEY, Object.fromEntries(entries));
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

function saveLastVideoId(id: string): void {
  try {
    localStorage.setItem(LAST_VIDEO_KEY, id);
  } catch {
    /* ignore */
  }
}

// ---------- stream cache ----------

const streamCache = new Map<string, { stream: TrackStream; at: number }>();
const inflight = new Map<string, Promise<TrackStream>>();

function readPersistedStreams(): Record<string, { stream: TrackStream; at: number }> {
  return readJson<Record<string, { stream: TrackStream; at: number }>>(STREAM_CACHE_KEY, {});
}

function persistedStream(key: string): TrackStream | null {
  const entry = readPersistedStreams()[key];
  if (!entry || Date.now() - entry.at > STREAM_TTL_MS) return null;
  return entry.stream ?? null;
}

function persistStream(key: string, stream: TrackStream): void {
  try {
    const map = readPersistedStreams();
    map[key] = { stream, at: Date.now() };
    const entries = Object.entries(map)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, PERSISTED_STREAMS);
    writeJson(STREAM_CACHE_KEY, Object.fromEntries(entries));
  } catch {
    /* ignore */
  }
}

function forgetPersistedStreams(trackId?: string): void {
  try {
    if (!trackId) {
      writeJson(STREAM_CACHE_KEY, {});
      return;
    }
    const map = readPersistedStreams();
    for (const key of Object.keys(map)) {
      if (key === trackId || key.startsWith(`${trackId}:`)) delete map[key];
    }
    writeJson(STREAM_CACHE_KEY, map);
  } catch {
    /* ignore */
  }
}

/** Resolve with the first non-null result; null only when every task failed. */
async function firstHit<T>(tasks: Array<() => Promise<T | null>>): Promise<T | null> {
  if (!tasks.length) return null;
  return new Promise<T | null>((resolve) => {
    let pending = tasks.length;
    let settled = false;
    const finish = (value: T | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    for (const task of tasks) {
      task()
        .then((value) => {
          if (value != null) finish(value);
        })
        .catch(() => null)
        .finally(() => {
          pending--;
          if (pending === 0) finish(null);
        });
    }
  });
}

// ---------- fetch helpers ----------

class HttpError extends Error {
  status?: number;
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
    if (!res.ok) {
      const message =
        (typeof data === "object" && data && ("message" in data || "error" in data)
          ? String((data as any).message || (data as any).error)
          : text) || `HTTP ${res.status}`;
      const err = new HttpError(message);
      err.status = res.status;
      throw err;
    }
    return { status: res.status, data };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      const timeoutErr = new HttpError("Request timed out");
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

// ---------- diagnostics ----------

let currentDiagnostic: ResolveDiagnostic | null = readJson<ResolveDiagnostic | null>(RESOLVE_DIAG_KEY, null);
let diagnosticHistory: ResolveDiagnostic[] = readJson<ResolveDiagnostic[]>(RESOLVE_DIAG_HISTORY_KEY, []);

function saveDiagnostic(diag: ResolveDiagnostic): void {
  currentDiagnostic = diag;
  writeJson(RESOLVE_DIAG_KEY, diag);
  diagnosticHistory = [diag, ...diagnosticHistory].slice(0, 5);
  writeJson(RESOLVE_DIAG_HISTORY_KEY, diagnosticHistory);
}

export function getLastPlaybackDiagnostic(): ResolveDiagnostic | null {
  return currentDiagnostic;
}

export function getLastResolveDiagnostic(): ResolveDiagnostic | null {
  return currentDiagnostic ?? diagnosticHistory[0] ?? null;
}

export function getResolveDiagnosticHistory(): ResolveDiagnostic[] {
  return diagnosticHistory;
}

// ---------- search ----------

interface PipedSearchItem {
  url?: string;
  title?: string;
  uploaderName?: string;
  duration?: number;
  type?: string;
}

const VIDEO_ID = /[?&]v=([A-Za-z0-9_-]{11})/;

async function searchPiped(instance: string, track: Track, diag: ResolveDiagnostic): Promise<string | null> {
  const started = Date.now();
  try {
    const q = `${track.artist} ${track.title}`.trim();
    const url = `${instance}/search?q=${encodeURIComponent(q)}&filter=music_songs`;
    const { status, data } = await fetchJson(url, SEARCH_TIMEOUT_MS);
    const items = ((data as { items?: PipedSearchItem[] })?.items ?? []).filter((i) =>
      i.type ? i.type === "stream" : true
    );
    const ms = Date.now() - started;
    setHealth(instance, "search", true, { status, ms });

    if (!items.length) {
      diag.attempts.push({ stage: "search", instance, status, error: "no results", ok: false, at: Date.now() });
      return null;
    }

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
          if (item.duration < 30 && track.duration >= 60) score -= 5;
        }
        return { item, score };
      })
      .sort((a, b) => b.score - a.score);

    for (const { item, score } of scored) {
      // Reject weak matches so a different song never plays.
      if (score < 2) continue;
      if (track.duration && item.duration && Math.abs(item.duration - track.duration) > Math.max(30, track.duration * 0.2)) {
        continue;
      }
      const match = VIDEO_ID.exec(item.url ?? "");
      if (match) {
        diag.attempts.push({ stage: "search", instance, status, ok: true, at: Date.now() });
        return match[1];
      }
    }
    diag.attempts.push({ stage: "search", instance, status, error: "no video id", ok: false, at: Date.now() });
    return null;
  } catch (err) {
    const httpErr = err as HttpError;
    const ms = Date.now() - started;
    setHealth(instance, "search", false, { status: httpErr.status, error: httpErr.message, ms });
    diag.attempts.push({
      stage: "search",
      instance,
      status: httpErr.status,
      error: httpErr.message,
      ok: false,
      at: Date.now(),
    });
    return null;
  }
}

async function searchInvidious(instance: string, track: Track, diag: ResolveDiagnostic): Promise<string | null> {
  const started = Date.now();
  try {
    const q = `${track.artist} ${track.title}`.trim();
    const url = `${instance}/api/v1/search?q=${encodeURIComponent(q)}&type=video`;
    const { status, data } = await fetchJson(url, SEARCH_TIMEOUT_MS);
    const items = Array.isArray(data) ? data : [];
    const ms = Date.now() - started;
    setHealth(instance, "search", true, { status, ms });

    if (!items.length) {
      diag.attempts.push({ stage: "invidious-search", instance, status, error: "no results", ok: false, at: Date.now() });
      return null;
    }

    const wanted = fingerprint(track);
    const scored = items
      .map((item: any) => {
        const title = String(item.title ?? "").toLowerCase();
        const author = String(item.author ?? "").toLowerCase();
        let score = 0;
        if (title.includes(track.title.toLowerCase().slice(0, 18))) score += 2;
        if (author && wanted.includes(author)) score += 2;
        if (track.duration && item.lengthSeconds) {
          const diff = Math.abs(item.lengthSeconds - track.duration);
          if (diff <= 4) score += 3;
          else if (diff <= 15) score += 1;
        }
        return { item, score };
      })
      .sort((a: any, b: any) => b.score - a.score);

    for (const { item, score } of scored) {
      if (score < 2) continue;
      if (track.duration && item.lengthSeconds && Math.abs(item.lengthSeconds - track.duration) > Math.max(30, track.duration * 0.2)) {
        continue;
      }
      if (item.videoId) {
        diag.attempts.push({ stage: "invidious-search", instance, status, ok: true, at: Date.now() });
        return String(item.videoId);
      }
    }
    diag.attempts.push({ stage: "invidious-search", instance, status, error: "no video id", ok: false, at: Date.now() });
    return null;
  } catch (err) {
    const httpErr = err as HttpError;
    const ms = Date.now() - started;
    setHealth(instance, "search", false, { status: httpErr.status, error: httpErr.message, ms });
    diag.attempts.push({
      stage: "invidious-search",
      instance,
      status: httpErr.status,
      error: httpErr.message,
      ok: false,
      at: Date.now(),
    });
    return null;
  }
}

// ---------- streams ----------

interface PipedAudioStream {
  url?: string;
  bitrate?: number;
  mimeType?: string;
  codec?: string;
  itag?: number;
}

interface PipedStreamsResponse {
  audioStreams?: PipedAudioStream[];
  duration?: number;
  title?: string;
  error?: string;
  message?: string;
}

function supportsMime(mime: string): boolean {
  try {
    const a = document.createElement("audio");
    return a.canPlayType(mime || "") !== "";
  } catch {
    return true;
  }
}

function isAacStream(s: { itag?: number; mimeType?: string; type?: string; codec?: string }): boolean {
  const itag = Number(s?.itag ?? 0);
  if (itag === 140 || itag === 141) return true;
  const mime = String(s?.mimeType ?? s?.type ?? "").toLowerCase();
  const codec = String(s?.codec ?? "").toLowerCase();
  return mime.includes("mp4") || mime.includes("m4a") || codec.includes("mp4a");
}

function aacRank(s: { itag?: number; mimeType?: string; type?: string; codec?: string }): number {
  return isAacStream(s) ? 0 : 1;
}

function pickPipedStream(pool: any[], tier?: Quality): any {
  const q = tier ?? "high";
  const items = pool.map((s) => ({ s, br: Number(s?.bitrate ?? 0) }));
  if (q === "saver") {
    items.sort((a, b) => a.br - b.br || aacRank(a.s) - aacRank(b.s));
  } else if (q === "balanced") {
    items.sort((a, b) => Math.abs(a.br - 128) - Math.abs(b.br - 128) || aacRank(a.s) - aacRank(b.s));
  } else {
    items.sort((a, b) => b.br - a.br || aacRank(a.s) - aacRank(b.s));
  }
  return items[0]?.s ?? pool[0];
}

function pickInvidiousStream(pool: any[], tier?: Quality): any {
  const q = tier ?? "high";
  const items = pool.map((s) => ({ s, br: Number(s?.bitrate ?? 0) }));
  if (q === "saver") {
    items.sort((a, b) => a.br - b.br || aacRank(a.s) - aacRank(b.s));
  } else if (q === "balanced") {
    items.sort((a, b) => Math.abs(a.br - 128) - Math.abs(b.br - 128) || aacRank(a.s) - aacRank(b.s));
  } else {
    items.sort((a, b) => b.br - a.br || aacRank(a.s) - aacRank(b.s));
  }
  return items[0]?.s ?? pool[0];
}

async function streamFromPiped(instance: string, videoId: string, track: Track, diag: ResolveDiagnostic, quality?: Quality): Promise<TrackStream> {
  const started = Date.now();
  try {
    const { status, data } = await fetchJson(`${instance}/streams/${videoId}`);
    const d = data as PipedStreamsResponse;
    if (d?.error || d?.message) {
      const msg = d.message || d.error || "Instance refused the stream";
      const err = new HttpError(msg);
      err.status = status;
      throw err;
    }
    const audioOnly = (d.audioStreams ?? []).filter((s) => !!s.url && (s.mimeType ?? "").toLowerCase().startsWith("audio/"));
    const ms = Date.now() - started;

    if (!audioOnly.length) {
      setHealth(instance, "streams", false, { status, error: "No audio-only stream", ms });
      diag.attempts.push({ stage: "streams", instance, status, error: "No audio-only stream", ok: false, at: Date.now() });
      throw new HttpError("No audio-only stream was returned");
    }

    const duration = d.duration ?? 0;
    if (duration < 60) {
      const msg = `Stream too short (${duration}s)`;
      setHealth(instance, "streams", false, { status, error: msg, ms });
      diag.attempts.push({ stage: "streams", instance, status, error: msg, ok: false, at: Date.now() });
      throw new HttpError(msg);
    }
    if (track.duration && track.duration >= 60) {
      const diff = Math.abs(duration - track.duration);
      if (diff > Math.max(15, track.duration * 0.2)) {
        const msg = `Duration mismatch — got ${duration}s, expected ~${track.duration}s`;
        setHealth(instance, "streams", false, { status, error: msg, ms });
        diag.attempts.push({ stage: "streams", instance, status, error: msg, ok: false, at: Date.now() });
        throw new HttpError(msg);
      }
    }

    const supported = audioOnly.filter((s) => supportsMime(s.mimeType ?? ""));
    const pool = supported.length ? supported : audioOnly;
    const best = pickPipedStream(pool, quality);
    const stream: TrackStream = {
      url: best.url as string,
      videoId,
      duration: duration || track.duration,
      bitrate: best.bitrate ?? 0,
      itag: Number(best.itag ?? 0) || undefined,
      mimeType: best.mimeType ?? "audio/webm",
      instance,
      source: "piped",
    };

    const valid = await probeStreamUrl(stream.url);
    if (!valid) {
      const msg = "Stream URL failed validation";
      setHealth(instance, "streams", false, { status, error: msg, ms });
      diag.attempts.push({ stage: "streams", instance, status, error: msg, ok: false, at: Date.now() });
      throw new HttpError(msg);
    }

    setHealth(instance, "streams", true, { status, ms });
    diag.attempts.push({ stage: "streams", instance, status, ok: true, at: Date.now() });
    return stream;
  } catch (err) {
    const httpErr = err as HttpError;
    if (!diag.attempts.find((a) => a.instance === instance && a.stage === "streams" && !a.ok && a.error === httpErr.message)) {
      // Record if not already recorded above.
    }
    // Ensure at least one attempt record for unexpected errors.
    const already = diag.attempts.some((a) => a.instance === instance && a.stage === "streams" && a.at >= started);
    if (!already) {
      setHealth(instance, "streams", false, { status: httpErr.status, error: httpErr.message });
      diag.attempts.push({
        stage: "streams",
        instance,
        status: httpErr.status,
        error: httpErr.message,
        ok: false,
        at: Date.now(),
      });
    }
    throw err;
  }
}

async function streamFromInvidious(instance: string, videoId: string, track: Track, diag: ResolveDiagnostic, quality?: Quality): Promise<TrackStream> {
  const started = Date.now();
  try {
    const { status, data } = await fetchJson(`${instance}/api/v1/videos/${videoId}`);
    const d = data as any;
    const adaptive = Array.isArray(d?.adaptiveFormats) ? d.adaptiveFormats : [];
    const audioAdaptive = adaptive.filter((f: any) => String(f?.type ?? "").startsWith("audio/"));
    let candidates = audioAdaptive;
    if (!candidates.length && Array.isArray(d?.formatStreams)) {
      candidates = d.formatStreams.filter((f: any) => String(f?.type ?? "").startsWith("audio/"));
    }
    const ms = Date.now() - started;

    if (!candidates.length) {
      setHealth(instance, "streams", false, { status, error: "No audio format", ms });
      diag.attempts.push({ stage: "invidious-streams", instance, status, error: "No audio format", ok: false, at: Date.now() });
      throw new HttpError("No audio format returned");
    }

    const duration = Number(d?.lengthSeconds ?? 0);
    if (duration < 60) {
      const msg = `Stream too short (${duration}s)`;
      setHealth(instance, "streams", false, { status, error: msg, ms });
      diag.attempts.push({ stage: "invidious-streams", instance, status, error: msg, ok: false, at: Date.now() });
      throw new HttpError(msg);
    }
    if (track.duration && track.duration >= 60) {
      const diff = Math.abs(duration - track.duration);
      if (diff > Math.max(15, track.duration * 0.2)) {
        const msg = `Duration mismatch — got ${duration}s, expected ~${track.duration}s`;
        setHealth(instance, "streams", false, { status, error: msg, ms });
        diag.attempts.push({ stage: "invidious-streams", instance, status, error: msg, ok: false, at: Date.now() });
        throw new HttpError(msg);
      }
    }

    const supported = candidates.filter((f: any) => supportsMime(String(f?.type ?? "")));
    const pool = supported.length ? supported : candidates;
    const best = pickInvidiousStream(pool, quality);
    const stream: TrackStream = {
      url: String(best.url),
      videoId,
      duration: duration || track.duration,
      bitrate: Number(best.bitrate ?? 0),
      itag: Number(best.itag ?? 0) || undefined,
      mimeType: String(best.type ?? "").split(";")[0].trim() || "audio/webm",
      instance,
      source: "invidious",
    };

    const valid = await probeStreamUrl(stream.url);
    if (!valid) {
      const msg = "Stream URL failed validation";
      setHealth(instance, "streams", false, { status, error: msg, ms });
      diag.attempts.push({ stage: "invidious-streams", instance, status, error: msg, ok: false, at: Date.now() });
      throw new HttpError(msg);
    }

    setHealth(instance, "streams", true, { status, ms });
    diag.attempts.push({ stage: "invidious-streams", instance, status, ok: true, at: Date.now() });
    return stream;
  } catch (err) {
    const httpErr = err as HttpError;
    const already = diag.attempts.some((a) => a.instance === instance && a.stage === "invidious-streams" && a.at >= started);
    if (!already) {
      setHealth(instance, "streams", false, { status: httpErr.status, error: httpErr.message });
      diag.attempts.push({
        stage: "invidious-streams",
        instance,
        status: httpErr.status,
        error: httpErr.message,
        ok: false,
        at: Date.now(),
      });
    }
    throw err;
  }
}

async function probeStreamUrl(url: string): Promise<boolean> {
  return validateStreamUrl(url, undefined, undefined);
}

/** Never let the probe delay playback: an unconfirmed URL counts as usable. */
async function validateStreamUrl(
  url: string,
  _mimeType: string | undefined,
  _diag: ResolveDiagnostic | undefined
): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => resolve(true), PROBE_DEADLINE_MS);
  });
  try {
    return await Promise.race([probe(url), deadline]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function probe(url: string): Promise<boolean> {
  const tryFetch = async (method: string, range?: string): Promise<boolean | null> => {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), STREAM_PROBE_TIMEOUT_MS);
      const headers: Record<string, string> = {};
      if (range) headers.Range = range;
      const res = await fetch(url, { method, headers, signal: controller.signal, cache: "no-store", mode: "cors" });
      clearTimeout(timer);
      if (!res.ok && res.status !== 206) return false;
      const ct = res.headers.get("content-type") || "";
      if (ct && !ct.includes("audio") && !ct.includes("octet-stream") && !ct.includes("video")) return false;
      return true;
    } catch {
      return null;
    }
  };

  let result = await tryFetch("HEAD");
  if (result === null) result = await tryFetch("GET", "bytes=0-0");
  if (result === null) {
    // Could not validate due to CORS/network; do not block playback.
    return true;
  }
  return result;
}

// ---------- resolve ----------

export function resolveTrackStream(track: Track, force = false, quality?: Quality): Promise<TrackStream> {
  const key = `${track.id}:${quality ?? ""}`;
  const running = inflight.get(key);
  if (running && !force) return running;
  const job = resolveTrackStreamInner(track, force, quality).finally(() => {
    if (inflight.get(key) === job) inflight.delete(key);
  });
  inflight.set(key, job);
  return job;
}

async function resolveTrackStreamInner(track: Track, force: boolean, quality?: Quality): Promise<TrackStream> {
  bumpRotation();
  const startedAt = Date.now();
  const diag: ResolveDiagnostic = {
    trackId: track.id,
    title: track.title,
    artist: track.artist,
    startedAt,
    finishedAt: startedAt,
    source: "none",
    attempts: [],
  };

  try {
    const cacheKey = `${track.id}:${quality ?? ""}`;
    let cached = force ? null : streamCache.get(cacheKey) ?? null;
    if (!cached) {
      // Survive a page reload: a stream resolved minutes ago starts at once.
      const stored = force ? null : persistedStream(cacheKey);
      if (stored) {
        cached = { stream: stored, at: Date.now() };
        streamCache.set(cacheKey, cached);
      }
    }
    if (cached && Date.now() - cached.at < STREAM_TTL_MS) {
      diag.finishedAt = Date.now();
      diag.source = cached.stream.source;
      diag.quality = quality;
      diag.itag = cached.stream.itag;
      diag.mimeType = cached.stream.mimeType;
      diag.bitrate = cached.stream.bitrate;
      diag.videoId = cached.stream.videoId;
      diag.streamUrl = cached.stream.url;
      saveDiagnostic(diag);
      return cached.stream;
    }

    const piped = await getPipedInstanceList();
    const custom = getCustomPipedInstance();
    const baseInstances = custom ? [custom, ...piped] : [...piped];
    const instances = [...new Set(baseInstances.map(normalizeUrl).filter(Boolean))];

    // Search stage.
    let videoId: string | null = force ? null : (track.youtubeId || cachedVideoId(track));
    let searchInstance: string | null = null;
    if (!videoId) {
      const sortedSearch = sortInstances(instances, "search");
      const searchOrder = custom && sortedSearch.includes(custom)
        ? [custom, ...sortedSearch.filter((x) => x !== custom)]
        : sortedSearch;
      const usableSearch = searchOrder.filter((instance) => {
        if (isInCooldown(instance) && instance !== custom) {
          diag.attempts.push({ stage: "search", instance, status: 0, error: "cooldown active", ok: false, at: Date.now() });
          return false;
        }
        return true;
      });
      // Ask several servers at once and keep the first answer.
      for (let i = 0; i < usableSearch.length; i += RACE_WIDTH) {
        const batch = usableSearch.slice(i, i + RACE_WIDTH);
        const hit = await firstHit(
          batch.map((instance) => async () => {
            const id = await searchPiped(instance, track, diag);
            return id ? { id, instance } : null;
          })
        );
        if (hit) {
          videoId = hit.id;
          searchInstance = hit.instance;
          if (!force) saveVideoId(track, hit.id);
          break;
        }
      }
    }

    // Invidious search fallback.
    if (!videoId) {
      const invInstances = await getInvidiousInstanceList();
      const invOrder = sortInstances(invInstances, "search");
      const usableInv = invOrder.filter((instance) => {
        if (isInCooldown(instance)) {
          diag.attempts.push({ stage: "invidious-search", instance, status: 0, error: "cooldown active", ok: false, at: Date.now() });
          return false;
        }
        return true;
      });
      for (let i = 0; i < usableInv.length; i += RACE_WIDTH) {
        const batch = usableInv.slice(i, i + RACE_WIDTH);
        const hit = await firstHit(
          batch.map((instance) => async () => {
            const id = await searchInvidious(instance, track, diag);
            return id ? { id, instance } : null;
          })
        );
        if (hit) {
          videoId = hit.id;
          searchInstance = hit.instance;
          break;
        }
      }
    }

    if (!videoId) {
      const searchAttempts = diag.attempts.filter((a) => a.stage === "search" || a.stage === "invidious-search");
      const allBlocked = searchAttempts.length > 0 && searchAttempts.every((a) => /LOGIN_REQUIRED|blocked|500/i.test(a.error || ""));
      const allUnreachable = searchAttempts.length > 0 && searchAttempts.every((a) => /timed out|unreachable|HTTP|NetworkError|Failed to fetch|cooldown/i.test(a.error || ""));
      if (allBlocked) throw new Error("BLOCKED");
      if (allUnreachable) throw new Error("UNREACHABLE");
      throw new Error("NO_MATCH");
    }

    // Streams stage: Piped.
    let stream: TrackStream | null = null;
    const streamsOrder: string[] = [];
    if (custom && instances.includes(custom) && !streamsOrder.includes(custom)) streamsOrder.push(custom);
    if (searchInstance && instances.includes(searchInstance) && !streamsOrder.includes(searchInstance)) streamsOrder.push(searchInstance);
    for (const inst of sortInstances(instances, "streams")) {
      if (!streamsOrder.includes(inst)) streamsOrder.push(inst);
    }

    let allBlocked = true;
    let allUnreachable = true;
    let sawResult = false;
    const noteFailure = (err: unknown): null => {
      const httpErr = err as HttpError;
      const msg = httpErr?.message || "";
      if (!/LOGIN_REQUIRED|blocked|500/i.test(msg)) allBlocked = false;
      if (!/timed out|unreachable|HTTP|NetworkError|Failed to fetch/i.test(msg)) allUnreachable = false;
      sawResult = true;
      return null;
    };

    const vid = videoId;
    const usableStreamHosts = streamsOrder.filter((instance) => {
      if (isInCooldown(instance) && instance !== custom) {
        diag.attempts.push({ stage: "streams", instance, status: 0, error: "cooldown active", ok: false, at: Date.now() });
        return false;
      }
      return true;
    });

    // Race several servers so one slow host cannot hold up playback.
    for (let i = 0; i < usableStreamHosts.length && !stream; i += RACE_WIDTH) {
      const batch = usableStreamHosts.slice(i, i + RACE_WIDTH);
      stream = await firstHit(
        batch.map((instance) => () =>
          streamFromPiped(instance, vid, track, diag, quality).catch(noteFailure)
        )
      );
    }

    // Invidious streams fallback.
    if (!stream) {
      const invInstances = await getInvidiousInstanceList();
      const invOrder = sortInstances(invInstances, "streams");
      const usableInvHosts = invOrder.filter((instance) => {
        if (isInCooldown(instance)) {
          diag.attempts.push({ stage: "invidious-streams", instance, status: 0, error: "cooldown active", ok: false, at: Date.now() });
          return false;
        }
        return true;
      });
      for (let i = 0; i < usableInvHosts.length && !stream; i += RACE_WIDTH) {
        const batch = usableInvHosts.slice(i, i + RACE_WIDTH);
        stream = await firstHit(
          batch.map((instance) => () =>
            streamFromInvidious(instance, vid, track, diag, quality).catch(noteFailure)
          )
        );
      }
    }

    if (!stream) {
      if (allBlocked && sawResult) throw new Error("BLOCKED");
      if (allUnreachable && sawResult) throw new Error("UNREACHABLE");
      throw new Error("NO_STREAM");
    }

    streamCache.set(cacheKey, { stream, at: Date.now() });
    persistStream(cacheKey, stream);
    saveVideoId(track, videoId);
    saveLastVideoId(videoId);

    diag.finishedAt = Date.now();
    diag.source = stream.source;
    diag.quality = quality;
    diag.itag = stream.itag;
    diag.mimeType = stream.mimeType;
    diag.bitrate = stream.bitrate;
    diag.videoId = stream.videoId;
    diag.streamUrl = stream.url;
    saveDiagnostic(diag);
    return stream;
  } catch (err) {
    const httpErr = err as HttpError;
    let message = httpErr.message || "No playable stream";
    if (message === "NO_MATCH") message = "No playable stream found for this song";
    if (message === "BLOCKED") message = "All song servers are blocked by YouTube right now — tap Retry";
    if (message === "UNREACHABLE") message = "Song servers are unreachable — check your connection and tap Retry";
    if (message === "NO_STREAM") message = "No playable stream found for this song";

    diag.finishedAt = Date.now();
    diag.source = "none";
    diag.error = message;
    saveDiagnostic(diag);

    streamCache.delete(track.id);
    throw new Error(message);
  }
}

export function clearStreamCache(trackId?: string): void {
  if (trackId) {
    for (const k of [...streamCache.keys()]) {
      if (k === trackId || k.startsWith(`${trackId}:`)) streamCache.delete(k);
    }
  } else {
    streamCache.clear();
  }
  forgetPersistedStreams(trackId);
}

export function recordPlaybackError(url: string, mimeType?: string, code?: number): void {
  try {
    let host = url;
    try { host = new URL(url).host; } catch { /* keep url */ }
    const detail = `playback failed: host=${host} mime=${mimeType ?? "?"} code=${code ?? "?"} url=${url}`;
    if (currentDiagnostic) {
      currentDiagnostic.error = detail;
      saveDiagnostic(currentDiagnostic);
    }
  } catch {
    /* ignore */
  }
}

export function setPipedInstance(url: string): void {
  setCustomPipedInstance(url);
  streamCache.clear();
}

export function pipedInstancesLegacy(): string[] {
  return pipedInstances();
}
