import type { Quality, Track } from "../../types";
import type { MusicSource, SearchCandidate, TrackStream } from "./types";
import {
  cachedStream,
  cachedVideoId,
  createPipedSource,
  getCustomPipedInstance,
  getHealth,
  isInCooldown,
  isPrunedInstance,
  isRaceAbort,
  newDiagnostic,
  pipedInstances,
  rememberStream,
  saveDiagnostic,
  saveLastVideoId,
  saveVideoId,
  getPipedInstanceList,
  getResolveDiagnosticHistory as getResolveDiagnosticHistorySafe,
} from "./pipedSource";

/** Hard stop for one tap-to-sound run. */
const TOTAL_BUDGET_MS = 30000;
/** After this, the loading text admits that servers are slow. */
const SLOW_AFTER_MS = 8000;
/** Upper bound for one streams race across every usable source. */
const STREAM_RACE_MS = 5600;

export interface ResolveStatus {
  trackId: string;
  text: string;
  at: number;
}

type StatusListener = (status: ResolveStatus) => void;

const statusListeners = new Set<StatusListener>();
let currentStatus: ResolveStatus | null = null;

function emitStatus(trackId: string, text: string): void {
  currentStatus = { trackId, text, at: Date.now() };
  for (const listener of statusListeners) {
    try {
      listener(currentStatus);
    } catch {
      /* ignore */
    }
  }
}

/** Loading-text updates. Returns an unsubscribe function. */
export function subscribeResolveStatus(listener: StatusListener): () => void {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
}

export function getResolveStatus(): ResolveStatus | null {
  return currentStatus;
}

function hostOf(url: string | undefined): string {
  if (!url) return "";
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function latencyOf(instance: string): number {
  const health = getHealth(instance);
  return Math.max(health.search.ms ?? 0, health.streams.ms ?? 0) || 9999;
}

function searchHealthy(instance: string): boolean {
  return getHealth(instance).search.ok === true;
}

function streamsHealthy(instance: string): boolean {
  return getHealth(instance).streams.ok === true;
}

function streamsBlocked(instance: string): boolean {
  return getHealth(instance).streams.ok === false;
}

/**
 * Every playback source, best first: the user's own server, then instances
 * whose streams probe passed (fastest first), then untested ones, then
 * streams-blocked ones. The order is stable and health-driven; it is never
 * shuffled between taps.
 */
export function listSources(): MusicSource[] {
  const custom = getCustomPipedInstance();
  const urls = pipedInstances();
  const sources = urls.map((url, index) =>
    createPipedSource(url, url === custom ? "self-hosted-piped" : "public-piped", index)
  );
  const group = (source: MusicSource): number => {
    const instance = source.instance ?? source.id;
    if (isPrunedInstance(instance)) return 4;
    if (source.kind === "self-hosted-piped") {
      return streamsBlocked(instance) || isInCooldown(instance, "streams") ? 2 : 0;
    }
    if (streamsHealthy(instance) && !isInCooldown(instance, "streams")) return 1;
    if (streamsBlocked(instance) || isInCooldown(instance, "streams")) return 3;
    return 2;
  };
  sources.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "self-hosted-piped" ? -1 : 1;
    const ga = group(a);
    const gb = group(b);
    if (ga !== gb) return ga - gb;
    const la = latencyOf(a.instance ?? a.id);
    const lb = latencyOf(b.instance ?? b.id);
    if (la !== lb) return la - lb;
    return getHealth(b.instance ?? b.id).lastGood - getHealth(a.instance ?? a.id).lastGood;
  });
  sources.forEach((source, index) => {
    source.rank = index;
  });
  return sources;
}

/**
 * Check the first few sources in rank order. Called on app start and when
 * Stream Health opens; there is no background timer.
 */
export async function refreshSourceHealth(): Promise<void> {
  const sources = listSources().slice(0, 6);
  await Promise.all(sources.map((source) => source.healthCheck().catch(() => undefined)));
}

/** The last song that really played, with the source that served it. */
export function lastServedSource(): { id: string; label: string; host: string; at: number } | null {
  const history = getResolveDiagnosticHistorySafe();
  for (const diag of history) {
    if (diag.error || !diag.servedBy) continue;
    const sources = listSources();
    const match =
      sources.find((s) => s.id === diag.servedBySource) ??
      sources.find((s) => s.instance === diag.servedBy);
    return {
      id: diag.servedBySource ?? diag.servedBy,
      label: match?.label ?? hostOf(diag.servedBy),
      host: hostOf(diag.servedBy),
      at: diag.startedAt,
    };
  }
  return null;
}

// ---------- source ordering ----------

function isUsable(source: MusicSource, force: boolean): boolean {
  if (!source.enabled) return false;
  const instance = source.instance ?? source.id;
  if (isPrunedInstance(instance)) return false;
  if (force) return true;
  return true;
}

/** Search order: this order only decides who answers first, not who plays. */
function orderSearchSources(sources: MusicSource[], force: boolean): MusicSource[] {
  const withSearch = sources.filter((s) => s.searchCandidates && isUsable(s, force));
  const fresh = withSearch.filter((s) => {
    const instance = s.instance ?? s.id;
    if (s.kind === "self-hosted-piped") return !isInCooldown(instance, "search");
    return searchHealthy(instance) || getHealth(instance).search.ok === null;
  });
  const pool = fresh.length ? fresh : withSearch.filter((s) => s.kind === "self-hosted-piped" || !isInCooldown(s.instance ?? s.id, "search"));
  return (pool.length ? pool : withSearch).slice(0, 12);
}

/**
 * Stream order and groups. Group 1 is tried first (My Server + healthy +
 * untested); group 2 (blocked or cooling down) is a last resort.
 */
function streamGroups(sources: MusicSource[], force: boolean): { primary: MusicSource[]; fallback: MusicSource[] } {
  const usable = sources.filter((s) => isUsable(s, force));
  const primary: MusicSource[] = [];
  const fallback: MusicSource[] = [];
  for (const source of usable) {
    const instance = source.instance ?? source.id;
    if (force) {
      primary.push(source);
      continue;
    }
    const cooling = isInCooldown(instance, "streams");
    const blocked = streamsBlocked(instance);
    if (source.kind === "self-hosted-piped") {
      if (cooling || blocked) fallback.push(source);
      else primary.unshift(source);
      continue;
    }
    if (blocked || cooling) fallback.push(source);
    else primary.push(source);
  }
  // Deduplicate, keep the ranked order.
  const seen = new Set<string>();
  const clean = (list: MusicSource[]) =>
    list.filter((s) => {
      if (seen.has(s.id)) return false;
      seen.add(s.id);
      return true;
    });
  return { primary: clean(primary), fallback: clean(fallback) };
}

// ---------- resolve ----------

const inflight = new Map<string, Promise<TrackStream>>();

export function resolveTrackStreamViaRegistry(
  track: Track,
  force = false,
  quality?: Quality
): Promise<TrackStream> {
  const key = `${track.id}:${quality ?? ""}`;
  const running = inflight.get(key);
  if (running && !force) return running;
  const job = resolveInner(track, force, quality).finally(() => {
    if (inflight.get(key) === job) inflight.delete(key);
  });
  inflight.set(key, job);
  return job;
}

/** Race every source on one candidate; first valid stream wins, rest abort. */
function raceStreams(
  sources: MusicSource[],
  track: Track,
  quality: Quality | undefined,
  candidate: SearchCandidate,
  diag: ReturnType<typeof newDiagnostic>,
  parent: AbortController
): Promise<TrackStream | null> {
  if (!sources.length) return Promise.resolve(null);
  const ac = new AbortController();
  const relay = () => ac.abort();
  parent.signal.addEventListener("abort", relay);
  return new Promise<TrackStream | null>((resolve) => {
    let pending = sources.length;
    let settled = false;
    const finish = (stream: TrackStream | null) => {
      if (settled) return;
      settled = true;
      ac.abort();
      parent.signal.removeEventListener("abort", relay);
      resolve(stream);
    };
    const safety = setTimeout(() => finish(null), STREAM_RACE_MS);
    const done = (stream: TrackStream | null) => {
      clearTimeout(safety);
      finish(stream);
    };
    for (const source of sources) {
      source
        .resolve(track, quality, candidate.videoId, diag, ac.signal)
        .then((stream) => done(stream))
        .catch(() => null)
        .finally(() => {
          pending--;
          if (pending === 0) done(null);
        });
    }
  });
}

async function resolveInner(track: Track, force: boolean, quality?: Quality): Promise<TrackStream> {
  const diag = newDiagnostic(track);
  const startedAt = Date.now();
  const controller = new AbortController();
  let settled = false;
  const budgetTimer = setTimeout(() => controller.abort(), TOTAL_BUDGET_MS);
  const slowTimer = setTimeout(() => {
    if (!controller.signal.aborted && !settled) emitStatus(track.id, "Servers busy, still trying…");
  }, SLOW_AFTER_MS);

  try {
    if (!force) {
      const cached = cachedStream(track.id, quality);
      if (cached) {
        diag.finishedAt = Date.now();
        diag.source = cached.stream.source;
        diag.quality = quality;
        diag.itag = cached.stream.itag;
        diag.mimeType = cached.stream.mimeType;
        diag.bitrate = cached.stream.bitrate;
        diag.videoId = cached.stream.videoId;
        diag.streamUrl = cached.stream.url;
        diag.servedBy = cached.stream.instance;
        diag.servedBySource = cached.stream.instance;
        saveDiagnostic(diag);
        settled = true;
        return cached.stream;
      }
    }

    // Warm the live instance list for later songs without blocking this one.
    void getPipedInstanceList();

    let sources = listSources();
    // Before play, refresh health only when the last check is over ten
    // minutes old. App start and Stream Health already refresh in the
    // background, so this is rare.
    const tenMinutes = 10 * 60 * 1000;
    const stale = sources.every((s) => {
      const h = getHealth(s.instance ?? s.id);
      const last = Math.max(h.search.at || 0, h.streams.at || 0);
      return !last || Date.now() - last > tenMinutes;
    });
    if (stale) {
      await refreshSourceHealth().catch(() => undefined);
      sources = listSources();
    }
    const candidates: SearchCandidate[] = [];
    const add = (candidate: SearchCandidate) => {
      if (candidate.videoId && !candidates.some((c) => c.videoId === candidate.videoId)) {
        candidates.push(candidate);
      }
    };

    const seeded = force ? null : track.youtubeId || cachedVideoId(track);
    if (seeded) add({ videoId: seeded, title: track.title, score: 100, reasons: ["saved video id"] });

    // A saved video id skips search; a failure then retries with force,
    // which searches again from scratch.
    const searchSources = seeded ? [] : orderSearchSources(sources, force);
    if (searchSources.length) {
      emitStatus(track.id, "Finding the song…");
      const results = await Promise.allSettled(
        searchSources.map((source) =>
          source.searchCandidates!(track, diag, controller.signal).catch((err) => {
            if (isRaceAbort(err)) return [] as SearchCandidate[];
            return [] as SearchCandidate[];
          })
        )
      );
      const merged: SearchCandidate[] = [];
      for (const result of results) {
        if (result.status !== "fulfilled") continue;
        for (const candidate of result.value) merged.push(candidate);
      }
      merged.sort((a, b) => b.score - a.score);
      for (const candidate of merged) add(candidate);
    }

    const top = candidates.sort((a, b) => b.score - a.score).slice(0, 5);
    diag.candidates = top.map((c) => ({ videoId: c.videoId, title: c.title, score: c.score }));

    if (!top.length) {
      const searchAttempts = diag.attempts.filter((a) => a.stage === "search");
      const allBlocked =
        searchAttempts.length > 0 &&
        searchAttempts.every((a) => /LOGIN_REQUIRED|blocked|HTTP 5\d\d/i.test(a.error || ""));
      if (allBlocked) throw new Error("BLOCKED");
      throw new Error("NO_MATCH");
    }

    const { primary, fallback } = streamGroups(sources, force);

    for (const candidate of top) {
      if (controller.signal.aborted || Date.now() - startedAt > TOTAL_BUDGET_MS) break;
      let stream = await raceStreams(primary, track, quality, candidate, diag, controller);
      if (!stream && fallback.length && Date.now() - startedAt < TOTAL_BUDGET_MS) {
        stream = await raceStreams(fallback, track, quality, candidate, diag, controller);
      }
      if (!stream) continue;

      rememberStream(track.id, quality, stream);
      saveVideoId(track, candidate.videoId);
      saveLastVideoId(candidate.videoId);

      diag.finishedAt = Date.now();
      diag.source = stream.source;
      diag.quality = quality;
      diag.itag = stream.itag;
      diag.mimeType = stream.mimeType;
      diag.bitrate = stream.bitrate;
      diag.videoId = stream.videoId;
      diag.streamUrl = stream.url;
      diag.servedBy = stream.instance;
      diag.servedBySource = stream.instance;
      diag.matchScore = candidate.score;
      diag.matchReasons = candidate.reasons;
      saveDiagnostic(diag);
      settled = true;
      emitStatus(track.id, "Ready");
      return stream;
    }

    // Every endpoint was either blocked by YouTube or dead: that is a server
    // wall, not a missing song. Say so, and point at My Server.
    const attempts = diag.attempts.filter((a) => a.stage === "streams" && !a.ok);
    const blockedCount = attempts.filter(
      (a) => (a.status !== undefined && a.status >= 500) || /LOGIN_REQUIRED|blocked|refused|denied/i.test(a.error || "")
    ).length;
    const unreachableCount = attempts.filter((a) =>
      /Failed to fetch|timed out|unreachable|NetworkError|^HTTP [45]\d\d|Not JSON/i.test(a.error || "")
    ).length;
    if (attempts.length && blockedCount > 0 && blockedCount + unreachableCount === attempts.length) {
      throw new Error("BLOCKED");
    }
    if (attempts.length && unreachableCount === attempts.length) throw new Error("UNREACHABLE");
    throw new Error("NO_STREAM");
  } catch (err) {
    let message = (err as Error).message || "No playable stream";
    if (message === "NO_MATCH") message = "No playable stream found for this song";
    if (message === "BLOCKED")
      message =
        "Public song servers are blocked by YouTube right now. Add your own server in Settings → Stream Health, or tap Retry.";
    if (message === "UNREACHABLE") message = "Song servers are unreachable — check your connection and tap Retry";
    if (message === "NO_STREAM") message = "No playable stream found for this song";

    diag.finishedAt = Date.now();
    diag.source = "none";
    diag.error = message;
    settled = true;
    saveDiagnostic(diag);
    emitStatus(track.id, message);
    throw new Error(message);
  } finally {
    clearTimeout(slowTimer);
    clearTimeout(budgetTimer);
  }
}
