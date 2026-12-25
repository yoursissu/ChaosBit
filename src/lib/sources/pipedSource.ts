import type { Quality, Track } from "../../types";
import type {
  FailureCategory,
  MusicSource,
  ResolveDiagnostic,
  SearchCandidate,
  SourceHealth,
  TrackStream,
} from "./types";
import { PlaybackFailure } from "./types";
import {
  appendPlaybackAttempt,
  classifyFailureCategory,
  clearServerWall,
  formatPlaybackErrorDetail,
  hostOfUrl,
  nextDayStats,
  normalizeDayStats,
  scrubDiagnostic,
  type DayStats,
} from "./failure";
import { scoreMatch } from "./matching";

const SEARCH_TIMEOUT_MS = 4000;
const STREAM_TIMEOUT_MS = 5000;
const PROBE_TIMEOUT_MS = 4000;
const STREAM_TTL_MS = 20 * 60 * 1000;
const COOLDOWN_BASE_MS = 5 * 60 * 1000;
const COOLDOWN_MAX_MS = 30 * 60 * 1000;
const DEAD_AFTER_MS = 7 * 24 * 60 * 60 * 1000;
const INSTANCE_LIST_TTL_MS = 24 * 60 * 60 * 1000;
const LIST_BUDGET_MS = 1200;
const STREAM_CACHE_KEY = "chaosbit:streams:v2";
const PERSISTED_STREAMS = 40;

/** A stable song used only for the streams health probe. */
const PROBE_VIDEO_ID = "dQw4w9WgXcQ";

const CUSTOM_INSTANCE_KEY = "chaosbit:piped:custom";
const VIDEO_CACHE_KEY = "chaosbit:piped:videos:v1";
const HEALTH_CACHE_KEY = "chaosbit:piped:health:v3";
const PIPED_LIST_KEY = "chaosbit:piped:instances:v2";
const RESOLVE_DIAG_KEY = "chaosbit:playback:resolve-diag:v2";
const RESOLVE_DIAG_HISTORY_KEY = "chaosbit:playback:resolve-diag-history:v1";
const HEALTH_EVENTS_KEY = "chaosbit:stream-health:events:v1";
const DAY_STATS_KEY = "chaosbit:stream-health:day:v1";
const SIMULATE_BLOCKED_KEY = "chaosbit:dev:simulate-blocked";
const SIMULATE_UNREACHABLE_KEY = "chaosbit:dev:simulate-unreachable";
const LAST_VIDEO_KEY = "chaosbit:piped:last-video";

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
  /** Earliest active stage cooldown, kept for the existing views. */
  cooldownUntil: number;
  lastGood: number;
  searchCooldownUntil: number;
  streamsCooldownUntil: number;
  searchFails: number;
  streamsFails: number;
  firstCheckAt: number;
}

export interface InstanceStatus {
  instance: string;
  source: "piped";
  health: InstanceHealth;
}

export function normalizeUrl(url: string): string {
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

/** A request cancelled because another source won the race, not a failure. */
export class RaceAbort extends Error {
  constructor() {
    super("cancelled");
  }
}

export function isRaceAbort(err: unknown): boolean {
  return err instanceof RaceAbort;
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
    const res = await fetch(
      "https://raw.githubusercontent.com/TeamPiped/documentation/main/content/docs/public-instances/index.md",
      { cache: "no-store" }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    const urls = Array.from(text.matchAll(/https?:\/\/[^\s)"]+/g))
      .map((m) => normalizeUrl(m[0]))
      .filter((u) => /piped/i.test(u) && /(api|pipedapi|piped-api)/i.test(u))
      .filter((u) => !/\/registered\/|\/badge/i.test(u));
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
    clearServerWall();
    return true;
  }
  if (!/^https?:\/\//i.test(trimmed)) return false;
  try {
    localStorage.setItem(CUSTOM_INSTANCE_KEY, normalizeUrl(trimmed));
  } catch {
    /* ignore */
  }
  clearServerWall();
  return true;
}

/** Dev-only switch that forces the blocked path for local checks. */
function devMode(): boolean {
  try {
    return !!import.meta.env?.DEV;
  } catch {
    return false;
  }
}

export function isSimulateBlocked(): boolean {
  if (!devMode()) return false;
  try {
    return localStorage.getItem(SIMULATE_BLOCKED_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSimulateBlocked(on: boolean): void {
  if (!devMode()) return;
  try {
    if (on) localStorage.setItem(SIMULATE_BLOCKED_KEY, "1");
    else localStorage.removeItem(SIMULATE_BLOCKED_KEY);
  } catch {
    /* ignore */
  }
  clearServerWall();
}

export function isSimulateUnreachable(): boolean {
  if (!devMode()) return false;
  try {
    return localStorage.getItem(SIMULATE_UNREACHABLE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setSimulateUnreachable(on: boolean): void {
  if (!devMode()) return;
  try {
    if (on) localStorage.setItem(SIMULATE_UNREACHABLE_KEY, "1");
    else localStorage.removeItem(SIMULATE_UNREACHABLE_KEY);
  } catch {
    /* ignore */
  }
  clearServerWall();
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

// ---------- health store ----------

function defaultHealth(): InstanceHealth {
  return {
    search: { ok: null, at: 0 },
    streams: { ok: null, at: 0 },
    cooldownUntil: 0,
    lastGood: 0,
    searchCooldownUntil: 0,
    streamsCooldownUntil: 0,
    searchFails: 0,
    streamsFails: 0,
    firstCheckAt: 0,
  };
}

function readHealthStore(): Record<string, InstanceHealth> {
  return readJson<Record<string, InstanceHealth>>(HEALTH_CACHE_KEY, {});
}

function writeHealthStore(store: Record<string, InstanceHealth>): void {
  writeJson(HEALTH_CACHE_KEY, store);
}

export function getHealth(instance: string): InstanceHealth {
  const store = readHealthStore();
  const stored = store[instance];
  return stored ? { ...defaultHealth(), ...stored } : defaultHealth();
}

function setHealth(
  instance: string,
  stage: "search" | "streams",
  ok: boolean,
  detail: { status?: number; error?: string; ms?: number },
  coolDown = true
): void {
  const store = readHealthStore();
  const current = { ...defaultHealth(), ...(store[instance] ?? {}) };
  const now = Date.now();
  const stageHealth: StageHealth = {
    ok,
    at: now,
    status: detail.status,
    error: detail.error,
    ms: detail.ms,
  };
  if (!current.firstCheckAt) current.firstCheckAt = now;
  if (stage === "search") {
    current.search = stageHealth;
    if (ok) {
      current.searchFails = 0;
      current.searchCooldownUntil = 0;
    } else if (coolDown) {
      current.searchFails += 1;
      current.searchCooldownUntil = now + Math.min(COOLDOWN_BASE_MS * 2 ** (current.searchFails - 1), COOLDOWN_MAX_MS);
    }
  } else {
    current.streams = stageHealth;
    if (ok) {
      current.streamsFails = 0;
      current.streamsCooldownUntil = 0;
    } else if (coolDown) {
      current.streamsFails += 1;
      current.streamsCooldownUntil = now + Math.min(COOLDOWN_BASE_MS * 2 ** (current.streamsFails - 1), COOLDOWN_MAX_MS);
    }
  }
  if (ok) current.lastGood = now;
  current.cooldownUntil = Math.max(
    current.searchCooldownUntil > now ? current.searchCooldownUntil : 0,
    current.streamsCooldownUntil > now ? current.streamsCooldownUntil : 0
  );
  // Record a rolling health event.
  try {
    const events = readJson<{ host: string; time: number; ok: boolean; stage: string; error?: string }[]>(
      HEALTH_EVENTS_KEY,
      []
    );
    events.unshift({ host: instance, time: now, ok, stage, error: detail.error });
    writeJson(HEALTH_EVENTS_KEY, events.slice(0, 50));
  } catch {
    /* ignore */
  }
  store[instance] = current;
  writeHealthStore(store);
}

/** An instance whose every check has failed for seven days is pruned from play. */
export function isPrunedInstance(instance: string): boolean {
  const health = getHealth(instance);
  if (!health.firstCheckAt) return false;
  if (Date.now() - health.firstCheckAt < DEAD_AFTER_MS) return false;
  return health.lastGood === 0 && health.search.ok === false && health.streams.ok === false;
}

export function isInCooldown(instance: string, stage?: "search" | "streams"): boolean {
  const health = getHealth(instance);
  const now = Date.now();
  if (stage === "search") return health.searchCooldownUntil > now;
  if (stage === "streams") return health.streamsCooldownUntil > now;
  return health.searchCooldownUntil > now || health.streamsCooldownUntil > now;
}

export function clearInstanceHealth(): void {
  try {
    localStorage.removeItem(HEALTH_CACHE_KEY);
  } catch {
    /* ignore */
  }
}

export function getHealthEvents(): { host: string; time: number; ok: boolean; stage: string; error?: string }[] {
  return readJson<{ host: string; time: number; ok: boolean; stage: string; error?: string }[]>(
    HEALTH_EVENTS_KEY,
    []
  );
}

export async function checkAllHosts(): Promise<void> {
  const statuses = getInstanceHealth();
  await Promise.all(statuses.map(({ instance }) => healthCheckInstance(instance).catch(() => undefined)));
}

export function getInstanceHealth(): InstanceStatus[] {
  const store = readHealthStore();
  return pipedInstances().map((instance) => ({
    instance,
    source: "piped" as const,
    health: { ...defaultHealth(), ...(store[instance] ?? {}) },
  }));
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
  category?: FailureCategory;
}

function categoryOfError(err: unknown): FailureCategory {
  const httpErr = err as HttpError;
  if (httpErr?.category) return httpErr.category;
  return classifyFailureCategory({
    status: httpErr?.status,
    message: httpErr?.message ?? String(err ?? ""),
    network: err instanceof TypeError,
  });
}

async function fetchJson(
  url: string,
  timeout = SEARCH_TIMEOUT_MS,
  external?: AbortSignal
): Promise<{ status: number; data: unknown }> {
  if (external?.aborted) throw new RaceAbort();
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeout);
  const relay = () => controller.abort();
  external?.addEventListener("abort", relay);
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
          ? String((data as { message?: unknown; error?: unknown }).message || (data as { error?: unknown }).error)
          : text) || `HTTP ${res.status}`;
      const err = new HttpError(message);
      err.status = res.status;
      throw err;
    }
    return { status: res.status, data };
  } catch (err) {
    if (external?.aborted) throw new RaceAbort();
    if (err instanceof Error && err.name === "AbortError" && timedOut) {
      const timeout = new HttpError("Request timed out");
      timeout.category = "timeout";
      throw timeout;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    external?.removeEventListener("abort", relay);
  }
}

// ---------- diagnostics ----------

let currentDiagnostic: ResolveDiagnostic | null = readJson<ResolveDiagnostic | null>(RESOLVE_DIAG_KEY, null);
let diagnosticHistory: ResolveDiagnostic[] = readJson<ResolveDiagnostic[]>(RESOLVE_DIAG_HISTORY_KEY, []);

function updateCurrentDiagnostic(diag: ResolveDiagnostic): void {
  const safe = scrubDiagnostic(diag);
  currentDiagnostic = safe;
  writeJson(RESOLVE_DIAG_KEY, safe);
  const idx = diagnosticHistory.findIndex((d) => d.trackId === safe.trackId && d.startedAt === safe.startedAt);
  if (idx >= 0) diagnosticHistory[idx] = safe;
  else diagnosticHistory = [safe, ...diagnosticHistory].slice(0, 5);
  writeJson(RESOLVE_DIAG_HISTORY_KEY, diagnosticHistory);
}

function saveDiagnostic(diag: ResolveDiagnostic): void {
  const safe = scrubDiagnostic(diag);
  currentDiagnostic = safe;
  writeJson(RESOLVE_DIAG_KEY, safe);
  diagnosticHistory = [
    safe,
    ...diagnosticHistory.filter((d) => !(d.trackId === safe.trackId && d.startedAt === safe.startedAt)),
  ].slice(0, 5);
  writeJson(RESOLVE_DIAG_HISTORY_KEY, diagnosticHistory);
}

export function getDayStats(): DayStats {
  const stored = readJson<DayStats | null>(DAY_STATS_KEY, null);
  return normalizeDayStats(stored);
}

export function recordDayOutcome(ok: boolean): void {
  const stored = readJson<DayStats | null>(DAY_STATS_KEY, null);
  writeJson(DAY_STATS_KEY, nextDayStats(stored, ok));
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

/**
 * Find up to five strict matches on one instance. A weak or wrong-version
 * candidate is dropped, not played. Nothing here puts the instance in
 * cooldown: a match rejection is a track problem, not a server problem.
 */
export async function searchPipedCandidates(
  instance: string,
  track: Track,
  diag: ResolveDiagnostic,
  signal?: AbortSignal
): Promise<SearchCandidate[]> {
  const started = Date.now();
  try {
    const q = `${track.artist} ${track.title}`.trim();
    const url = `${instance}/search?q=${encodeURIComponent(q)}&filter=music_songs`;
    const { status, data } = await fetchJson(url, SEARCH_TIMEOUT_MS, signal);
    const items = ((data as { items?: PipedSearchItem[] })?.items ?? []).filter((i) =>
      i.type ? i.type === "stream" : true
    );
    const ms = Date.now() - started;
    setHealth(instance, "search", true, { status, ms });

    if (!items.length) {
      diag.attempts.push({ stage: "search", instance, status, error: "no results", ok: false, at: Date.now(), ms, category: "bad-data" });
      return [];
    }

    const found: SearchCandidate[] = [];
    for (const item of items) {
      const match = scoreMatch(track, {
        title: item.title ?? "",
        uploader: item.uploaderName,
        duration: item.duration,
      });
      if (match.reject) continue;
      const id = VIDEO_ID.exec(item.url ?? "")?.[1];
      if (!id) continue;
      if (found.some((f) => f.videoId === id)) continue;
      found.push({
        videoId: id,
        title: item.title ?? "",
        uploader: item.uploaderName,
        duration: item.duration,
        score: match.score,
        reasons: match.reasons,
      });
    }
    found.sort((a, b) => b.score - a.score);
    const top = found.slice(0, 5);
    diag.attempts.push({
      stage: "search",
      instance,
      status,
      ok: top.length > 0,
      error: top.length ? undefined : `no strict match in ${items.length} results`,
      at: Date.now(),
      ms,
      category: top.length ? undefined : "bad-data",
    });
    return top;
  } catch (err) {
    if (isRaceAbort(err)) throw err;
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
      ms,
      category: categoryOfError(err),
    });
    return [];
  }
}

/** Legacy single-result helper kept for old import paths. */
async function searchPiped(
  instance: string,
  track: Track,
  diag: ResolveDiagnostic,
  signal?: AbortSignal
): Promise<string | null> {
  try {
    const list = await searchPipedCandidates(instance, track, diag, signal);
    return list[0]?.videoId ?? null;
  } catch {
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

function pickPipedStream(pool: unknown[], tier?: Quality): PipedAudioStream {
  const q = tier ?? "high";
  const items = (pool as PipedAudioStream[]).map((s) => ({ s, br: Number(s?.bitrate ?? 0) }));
  if (q === "saver") {
    items.sort((a, b) => a.br - b.br || aacRank(a.s) - aacRank(b.s));
  } else if (q === "balanced") {
    items.sort((a, b) => Math.abs(a.br - 128) - Math.abs(b.br - 128) || aacRank(a.s) - aacRank(b.s));
  } else {
    items.sort((a, b) => b.br - a.br || aacRank(a.s) - aacRank(b.s));
  }
  return items[0]?.s ?? (pool[0] as PipedAudioStream);
}

async function streamFromPiped(
  instance: string,
  videoId: string,
  track: Track,
  diag: ResolveDiagnostic,
  quality?: Quality,
  signal?: AbortSignal
): Promise<TrackStream> {
  const started = Date.now();
  try {
    const { status, data } = await fetchJson(`${instance}/streams/${videoId}`, STREAM_TIMEOUT_MS, signal);
    const d = data as PipedStreamsResponse;
    if (d?.error || d?.message) {
      const msg = d.message || d.error || "Instance refused the stream";
      const err = new HttpError(msg);
      err.status = status;
      throw err;
    }
    const audioOnly = (d.audioStreams ?? []).filter(
      (s) => !!s.url && (s.mimeType ?? "").toLowerCase().startsWith("audio/")
    );
    const ms = Date.now() - started;

    if (!audioOnly.length) {
      setHealth(instance, "streams", false, { status, error: "No audio-only stream", ms });
      diag.attempts.push({ stage: "streams", instance, status, error: "No audio-only stream", ok: false, at: Date.now(), ms, category: "bad-data" });
      throw new HttpError("No audio-only stream was returned");
    }

    const duration = d.duration ?? 0;
    // Wrong length means the wrong video. This is not the instance's fault.
    if (duration > 0 && duration < 60 && track.duration >= 60) {
      const msg = `Short sample (${duration}s), not the full song`;
      diag.attempts.push({ stage: "streams", instance, status, error: msg, ok: false, at: Date.now(), ms, category: "bad-data" });
      throw new HttpError(msg);
    }
    if (track.duration && track.duration >= 60 && duration > 0) {
      const diff = Math.abs(duration - track.duration);
      if (diff > Math.max(15, track.duration * 0.2)) {
        const msg = `Length off by ${diff}s (got ${duration}s, wanted ${track.duration}s)`;
        diag.attempts.push({ stage: "streams", instance, status, error: msg, ok: false, at: Date.now(), ms });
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

    setHealth(instance, "streams", true, { status, ms });
    diag.attempts.push({ stage: "streams", instance, status, ok: true, at: Date.now(), ms });
    return stream;
  } catch (err) {
    if (isRaceAbort(err)) throw err;
    const httpErr = err as HttpError;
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
        category: categoryOfError(err),
      });
    }
    throw err;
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

export function recordPlaybackError(
  url: string,
  mimeType?: string,
  code?: number,
  track?: Track
): void {
  try {
    const host = hostOfUrl(url);
    const detail = formatPlaybackErrorDetail(url, mimeType, code);
    recordDayOutcome(false);
    const matching = currentDiagnostic && (!track || currentDiagnostic.trackId === track.id) ? currentDiagnostic : null;
    if (matching) {
      updateCurrentDiagnostic(appendPlaybackAttempt(matching, detail, host));
    } else if (track) {
      const diag = newDiagnostic(track);
      diag.source = "none";
      diag.finishedAt = Date.now();
      updateCurrentDiagnostic(appendPlaybackAttempt(diag, detail, host));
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

// ---------- shared with the source registry ----------

export {
  cachedVideoId,
  firstHit,
  saveDiagnostic,
  saveLastVideoId,
  saveVideoId,
  searchPiped,
  streamFromPiped,
};

function streamKey(trackId: string, quality?: Quality): string {
  return `${trackId}:${quality ?? ""}`;
}

/** A stream resolved recently enough to play at once, memory or persisted. */
export function cachedStream(trackId: string, quality?: Quality): { stream: TrackStream; at: number } | null {
  const key = streamKey(trackId, quality);
  let cached = streamCache.get(key) ?? null;
  if (!cached) {
    const stored = persistedStream(key);
    if (stored) {
      cached = { stream: stored, at: Date.now() };
      streamCache.set(key, cached);
    }
  }
  if (cached && Date.now() - cached.at < STREAM_TTL_MS) return cached;
  return null;
}

/** Keep a stream for the next play, in memory and across a reload. */
export function rememberStream(trackId: string, quality: Quality | undefined, stream: TrackStream): void {
  const key = streamKey(trackId, quality);
  streamCache.set(key, { stream, at: Date.now() });
  persistStream(key, stream);
}

/** Blank diagnostic for a resolve run. The registry fills and saves it. */
export function newDiagnostic(track: Track): ResolveDiagnostic {
  const now = Date.now();
  return {
    trackId: track.id,
    title: track.title,
    artist: track.artist,
    startedAt: now,
    finishedAt: now,
    source: "none",
    attempts: [],
  };
}

/** One probe per stage, each with a hard 4s timeout. */
async function probe(url: string): Promise<{ ok: boolean; ms: number; status?: number; error?: string }> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(url, { cache: "no-store", signal: controller.signal });
    const ms = Date.now() - started;
    let ok = res.ok;
    let error: string | undefined = ok ? undefined : `HTTP ${res.status}`;
    if (ok && url.includes("/streams/")) {
      try {
        const data = (await res.json()) as PipedStreamsResponse & { error?: string };
        const audio = (data.audioStreams ?? []).filter(
          (s) => !!s.url && (s.mimeType ?? "").toLowerCase().startsWith("audio/")
        );
        if (!audio.length) {
          ok = false;
          error = data.message || data.error || "No audio stream";
        }
      } catch {
        ok = false;
        error = "Not JSON";
      }
    }
    return { ok, ms, status: res.status, error };
  } catch (err) {
    const ms = Date.now() - started;
    const message =
      err instanceof Error && err.name === "AbortError" ? "Timed out" : String((err as Error)?.message ?? err);
    return { ok: false, ms, error: message };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Check both stages of one instance. `ok` is true only when the streams
 * probe returned playable audio, because search alone cannot play a song.
 */
export async function healthCheckInstance(instance: string): Promise<SourceHealth> {
  const base = normalizeUrl(instance);
  const [search, streams] = await Promise.all([
    probe(`${base}/search?q=test&filter=music_songs`),
    probe(`${base}/streams/${PROBE_VIDEO_ID}`),
  ]);
  setHealth(base, "search", search.ok, { status: search.status, error: search.error, ms: search.ms });
  setHealth(base, "streams", streams.ok, { status: streams.status, error: streams.error, ms: streams.ms });
  const ms = Math.max(search.ms, streams.ms);
  return {
    ok: streams.ok,
    at: Date.now(),
    ms,
    status: streams.status,
    error: streams.ok ? undefined : streams.error,
    search: { ok: search.ok, at: Date.now(), ms: search.ms, status: search.status, error: search.error },
    streams: { ok: streams.ok, at: Date.now(), ms: streams.ms, status: streams.status, error: streams.error },
  };
}

/** Wrap one Piped instance as a ranked playback source. */
export function createPipedSource(
  instance: string,
  kind: "self-hosted-piped" | "public-piped",
  rank: number
): MusicSource {
  let host = instance;
  try {
    host = new URL(instance).host;
  } catch {
    /* keep the raw string */
  }
  return {
    id: instance,
    label: kind === "self-hosted-piped" ? "My Server" : host,
    kind,
    rank,
    enabled: true,
    instance,
    healthCheck: () => healthCheckInstance(instance),
    search: (track, diag) => searchPiped(instance, track, diag ?? newDiagnostic(track)),
    searchCandidates: (track, diag, signal) =>
      searchPipedCandidates(instance, track, diag ?? newDiagnostic(track), signal),
    resolve: async (track, quality, videoId, diag, signal) => {
      const d = diag ?? newDiagnostic(track);
      const vid = videoId ?? (await searchPiped(instance, track, d, signal));
      if (!vid) throw new PlaybackFailure("no-match", "NO_MATCH", { category: "bad-data" });
      return streamFromPiped(instance, vid, track, d, quality, signal);
    },
  };
}
