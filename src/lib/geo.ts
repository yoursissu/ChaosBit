import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Country detection.
 *
 * The client never sees an IP address. It asks the same-origin `/api/geo`
 * endpoint, which derives the country from edge headers (Cloudflare, Vercel,
 * App Engine) or performs the lookup server-side. The response only ever
 * carries an ISO 3166-1 alpha-2 code and the method that produced it.
 *
 * The answer is cached for six hours so a session does not re-ask on every
 * screen, and network changes trigger a re-detect that can be short-circuited
 * by the cache. Offline keeps the last known country and never blocks playback.
 */

export const GEO_ENDPOINT = "/api/geo";
export const GEO_TTL_MS = 6 * 60 * 60 * 1000;
const GEO_CACHE_KEY = "chaosbit:geo:country:v1";
const REQUEST_TIMEOUT_MS = 5000;
const REDETECT_DEBOUNCE_MS = 1500;

export type GeoSource = "edge" | "ip" | "cache" | "none";

export interface GeoDetection {
  /** ISO 3166-1 alpha-2, or null when nothing could be resolved. */
  country: string | null;
  source: GeoSource;
  /** When this country was first learned, and when it stops being trusted. */
  detectedAt: number | null;
  expiresAt: number | null;
}

interface GeoResponse {
  country?: unknown;
  source?: unknown;
  ttl?: unknown;
}

const ISO_CODE = /^[A-Z]{2}$/;
/** Codes that are not usable countries (Unknown, Tor, satellite, etc.). */
const NON_COUNTRIES = new Set(["XX", "T1", "A1", "A2", "O1", "EU", "AP", "ZZ"]);

export function isUsableCountry(value: unknown): value is string {
  return (
    typeof value === "string" &&
    ISO_CODE.test(value) &&
    !NON_COUNTRIES.has(value)
  );
}

interface CachedGeo {
  country: string;
  at: number;
}

function readCache(): CachedGeo | null {
  try {
    const raw = localStorage.getItem(GEO_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedGeo>;
    if (!isUsableCountry(parsed.country) || typeof parsed.at !== "number") return null;
    return { country: parsed.country, at: parsed.at };
  } catch {
    return null;
  }
}

function writeCache(country: string) {
  try {
    localStorage.setItem(GEO_CACHE_KEY, JSON.stringify({ country, at: Date.now() } satisfies CachedGeo));
  } catch {
    /* storage full or blocked — detection still works for this visit */
  }
}

export function clearGeoCache() {
  try {
    localStorage.removeItem(GEO_CACHE_KEY);
  } catch {
    /* ignore */
  }
}

/** Synchronous peek at the cached country, for first paint without a flash. */
export function cachedDetection(): GeoDetection | null {
  const cached = readCache();
  if (!cached) return null;
  return {
    country: cached.country,
    source: "cache",
    detectedAt: cached.at,
    expiresAt: cached.at + GEO_TTL_MS,
  };
}

/** One request to the server-side endpoint. No IP, no query string. */
async function requestDetection(signal?: AbortSignal): Promise<GeoDetection> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const forwardAbort = () => controller.abort();
  signal?.addEventListener("abort", forwardAbort);
  try {
    const res = await fetch(GEO_ENDPOINT, {
      method: "GET",
      headers: { Accept: "application/json" },
      cache: "no-store",
      // Same-origin only: keeps any host session cookie (preview auth) intact.
      // The request carries no identifiers of its own and the reply is a country code.
      credentials: "same-origin",
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`Detection endpoint returned ${res.status}`);
    const data = (await res.json()) as GeoResponse;
    if (!isUsableCountry(data.country)) {
      return { country: null, source: "none", detectedAt: null, expiresAt: null };
    }
    const at = Date.now();
    writeCache(data.country);
    return {
      country: data.country,
      source: data.source === "edge" ? "edge" : "ip",
      detectedAt: at,
      expiresAt: at + GEO_TTL_MS,
    };
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener("abort", forwardAbort);
  }
}

export type DetectionStatus = "idle" | "loading" | "ready" | "error";

interface GeoCountryState {
  status: DetectionStatus;
  detection: GeoDetection | null;
  error: string | null;
  offline: boolean;
}

/**
 * Live country detection. `enabled` is the user's privacy switch: while it is
 * off no request is made and no cached answer is used.
 */
export function useGeoCountry(enabled: boolean) {
  const cached = cachedDetection();
  const [state, setState] = useState<GeoCountryState>(() => ({
    status: cached ? "ready" : "idle",
    detection: cached,
    error: null,
    offline: typeof navigator !== "undefined" ? !navigator.onLine : false,
  }));
  const runRef = useRef<AbortController | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      runRef.current?.abort();
    };
  }, []);

  const run = useCallback(async (force: boolean) => {
    if (!enabled) return;
    const cachedNow = cachedDetection();
    if (!force && cachedNow && Date.now() - (cachedNow.detectedAt ?? 0) < GEO_TTL_MS) {
      setState({ status: "ready", detection: cachedNow, error: null, offline: false });
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      // Offline: keep the last known country (stale beats nothing) but say so.
      if (mounted.current) {
        setState({
          status: cachedNow ? "ready" : "error",
          detection: cachedNow,
          error: cachedNow ? null : "You are offline and no country is cached yet.",
          offline: true,
        });
      }
      return;
    }

    runRef.current?.abort();
    const controller = new AbortController();
    runRef.current = controller;
    setState((prev) => ({ ...prev, status: "loading", error: null, offline: false }));
    try {
      const detection = await requestDetection(controller.signal);
      if (!mounted.current || controller.signal.aborted) return;
      setState({
        status: detection.country ? "ready" : "error",
        detection,
        error: detection.country ? null : "This network did not report a country.",
        offline: false,
      });
    } catch (err) {
      if (!mounted.current || controller.signal.aborted) return;
      const stale = cachedDetection();
      setState({
        status: stale ? "ready" : "error",
        detection: stale,
        error:
          err instanceof Error && err.name === "AbortError"
            ? "Country detection timed out."
            : "Could not detect your country.",
        offline: false,
      });
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setState({ status: "idle", detection: null, error: null, offline: false });
      return;
    }
    void run(false);
  }, [enabled, run]);

  // Network changes: re-detect once things settle (a VPN flip can fire several
  // events). The cached country keeps playback and shelves stable meanwhile.
  useEffect(() => {
    if (!enabled) return;
    let timer: number | undefined;
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void run(true), REDETECT_DEBOUNCE_MS);
    };
    const onOffline = () => {
      setState((prev) => ({ ...prev, offline: true }));
      window.clearTimeout(timer);
    };
    window.addEventListener("online", schedule);
    window.addEventListener("offline", onOffline);
    const conn = (navigator as Navigator & { connection?: EventTarget }).connection;
    conn?.addEventListener("change", schedule);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", schedule);
      window.removeEventListener("offline", onOffline);
      conn?.removeEventListener("change", schedule);
    };
  }, [enabled, run]);

  const refresh = useCallback(() => void run(true), [run]);
  return { ...state, refresh };
}

/** Human-readable provenance for the UI. No IP, ever. */
export function geoSourceLabel(detection: GeoDetection | null): string {
  if (!detection?.country) return "Not detected";
  switch (detection.source) {
    case "edge":
      return "Detected from your network edge";
    case "ip":
      return "Detected from your network";
    case "cache":
      return "Detected on this device · cached for six hours";
    default:
      return "Not detected";
  }
}
