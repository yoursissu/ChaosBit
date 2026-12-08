import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  BlendPresetId,
  BlendedQueueItem,
  CrossBorderMixConfig,
  RegionProfile,
  Track,
} from "../types";
import { useGeoCountry, type DetectionStatus, type GeoSource } from "../lib/geo";
import { GLOBAL_REGION, discoveryProfiles, partnerProfiles, regionByCode } from "../lib/regions";
import { loadPartnerPool, loadRegionFeed, type RegionFeed } from "../lib/regionCatalog";
import {
  EMPTY_REGION_STATS,
  buildBlendedQueue,
  mixConfigFor,
  regionShare,
  type BlendResult,
  type RegionPlayStats,
} from "../lib/mix";
import { useApp } from "./store";

/**
 * Region + cross-border mix state.
 *
 * Sits inside AppProvider because listening analytics read the current track.
 * Everything it exposes is derived from two sources of truth: the detection
 * service (network → saved preference → global) and the generated mix.
 */

const PREFS_KEY = "chaosbit:geo-prefs:v1";
const STATS_KEY = "chaosbit:region-stats:v1";

interface GeoPrefs {
  autoDetect: boolean;
  /** Saved region; used when auto-detect is off or detection fails. */
  overrideCountry: string | null;
  preset: BlendPresetId;
  /** Explicit partner countries, or null to follow the region's neighbours. */
  partners: string[] | null;
}

const DEFAULT_PREFS: GeoPrefs = {
  autoDetect: true,
  overrideCountry: null,
  preset: "balanced",
  partners: null,
};

function readPrefs(): GeoPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<GeoPrefs>;
    return {
      autoDetect: typeof parsed.autoDetect === "boolean" ? parsed.autoDetect : DEFAULT_PREFS.autoDetect,
      overrideCountry: typeof parsed.overrideCountry === "string" ? parsed.overrideCountry : null,
      preset:
        parsed.preset === "local-heavy" || parsed.preset === "balanced" || parsed.preset === "discovery"
          ? parsed.preset
          : DEFAULT_PREFS.preset,
      partners: Array.isArray(parsed.partners)
        ? parsed.partners.filter((code): code is string => typeof code === "string").slice(0, 6)
        : null,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function writePrefs(prefs: GeoPrefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}

function readStats(): RegionPlayStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return EMPTY_REGION_STATS;
    const parsed = JSON.parse(raw) as Partial<RegionPlayStats>;
    return {
      local: Number(parsed.local) || 0,
      crossBorder: Number(parsed.crossBorder) || 0,
      discovery: Number(parsed.discovery) || 0,
    };
  } catch {
    return EMPTY_REGION_STATS;
  }
}

export type MixStatus = "idle" | "loading" | "ready" | "empty" | "error";

export interface MixState {
  status: MixStatus;
  result: BlendResult | null;
  feed: RegionFeed | null;
  error: string | null;
  /** Region the current mix was generated for, so a stale mix is never shown. */
  builtFor: string | null;
}

export type RegionSource = "network" | "manual" | "default";

interface GeoMixContextValue {
  region: RegionProfile;
  regionSource: RegionSource;
  detectedCountry: string | null;
  detectionSource: GeoSource | null;
  detectionStatus: DetectionStatus;
  detectionError: string | null;
  detectionOffline: boolean;
  autoDetect: boolean;
  setAutoDetect: (value: boolean) => void;
  setRegion: (code: string | null) => void;
  refreshDetection: () => void;

  partners: RegionProfile[];
  discoveryRegions: RegionProfile[];
  config: CrossBorderMixConfig;
  setPreset: (id: BlendPresetId) => void;
  togglePartner: (code: string) => void;

  mix: MixState;
  retryMix: () => void;
  playMix: () => void;
  playBlend: (region: RegionProfile) => void;

  feed: RegionFeed | null;
  stats: RegionPlayStats;
  share: ReturnType<typeof regionShare>;
  clearStats: () => void;
}

const GeoMixContext = createContext<GeoMixContextValue | null>(null);

export function useGeoMix(): GeoMixContextValue {
  const ctx = useContext(GeoMixContext);
  if (!ctx) throw new Error("useGeoMix must be used within GeoMixProvider");
  return ctx;
}

export function GeoMixProvider({ children }: { children: ReactNode }) {
  const { currentTrack, playTracks, toast } = useApp();
  const [prefs, setPrefs] = useState<GeoPrefs>(readPrefs);
  const [stats, setStats] = useState<RegionPlayStats>(readStats);
  const [mix, setMix] = useState<MixState>({
    status: "idle",
    result: null,
    feed: null,
    error: null,
    builtFor: null,
  });
  const [retryToken, setRetryToken] = useState(0);
  const requestId = useRef(0);

  const detection = useGeoCountry(prefs.autoDetect);

  // Fallback chain: network country → saved preference → global catalog.
  const networkRegion = prefs.autoDetect ? regionByCode(detection.detection?.country) : null;
  const savedRegion = regionByCode(prefs.overrideCountry);
  const region = networkRegion ?? savedRegion ?? GLOBAL_REGION;
  const regionSource: RegionSource = networkRegion ? "network" : savedRegion ? "manual" : "default";

  const partners = useMemo(() => {
    const explicit = prefs.partners
      ?.map((code) => regionByCode(code))
      .filter((p): p is RegionProfile => !!p && p.code !== region.code);
    if (explicit && explicit.length) return explicit.slice(0, 4);
    return partnerProfiles(region).slice(0, 4);
  }, [prefs.partners, region]);

  const discoveryRegions = useMemo(() => discoveryProfiles(region, 3), [region]);

  const config = useMemo<CrossBorderMixConfig>(
    () => mixConfigFor(region, prefs.preset, partners.map((p) => p.code)),
    [region, prefs.preset, partners]
  );

  const updatePrefs = useCallback((patch: Partial<GeoPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      writePrefs(next);
      return next;
    });
  }, []);

  const setAutoDetect = useCallback(
    (value: boolean) => {
      updatePrefs({ autoDetect: value });
      if (!value && !savedRegion) {
        // Turning detection off with nothing saved keeps the detected country
        // as the visible fallback instead of silently jumping to global.
        const detected = regionByCode(detection.detection?.country);
        if (detected) updatePrefs({ overrideCountry: detected.code });
      }
    },
    [detection.detection?.country, savedRegion, updatePrefs]
  );

  const setRegion = useCallback(
    (code: string | null) => {
      // Choosing a region is an explicit override: auto-detect steps aside,
      // which is what makes "switch regions at any time" predictable.
      updatePrefs({ overrideCountry: code, autoDetect: false });
    },
    [updatePrefs]
  );

  const setPreset = useCallback(
    (id: BlendPresetId) => {
      updatePrefs({ preset: id });
    },
    [updatePrefs]
  );

  const togglePartner = useCallback(
    (code: string) => {
      setPrefs((prev) => {
        const current = prev.partners ?? partners.map((p) => p.code);
        const next = current.includes(code)
          ? current.filter((c) => c !== code)
          : [...current, code].slice(0, 4);
        const value = { ...prev, partners: next.length ? next : [] };
        writePrefs(value);
        return value;
      });
    },
    [partners]
  );

  /* ------------------------------------------------------------ mix build */

  const partnerKey = partners.map((p) => p.code).join(",");
  const regionKey = region.code;

  useEffect(() => {
    const id = requestId.current + 1;
    requestId.current = id;
    let cancelled = false;
    const stale = () => cancelled || requestId.current !== id;

    setMix((prev) => ({
      status: "loading",
      result: prev.builtFor === regionKey ? prev.result : null,
      feed: prev.builtFor === regionKey ? prev.feed : null,
      error: null,
      builtFor: regionKey,
    }));

    void (async () => {
      try {
        const feed = await loadRegionFeed(region, 14);
        if (stale()) return;

        // Regional license availability already comes from the storefront
        // request. Sparse coverage widens the blend instead of showing nothing.
        let widened = false;
        const globalFallback: Track[] = [];
        if (feed.tracks.length < 8 && region.code !== GLOBAL_REGION.code) {
          const fallback = await loadPartnerPool(GLOBAL_REGION, "cross-border", 10);
          if (stale()) return;
          if (fallback.tracks.length) {
            widened = true;
            globalFallback.push(...fallback.tracks);
          }
        }

        const partnerPools = await Promise.all(
          partners.map((partner) => loadPartnerPool(partner, "cross-border", 10))
        );
        if (stale()) return;

        const discoveryPools =
          config.discoveryShare > 0
            ? await Promise.all(
                discoveryRegions.map((profile) => loadPartnerPool(profile, "discovery", 8))
              )
            : [];
        if (stale()) return;

        const crossBorder = [...partnerPools.flatMap((pool) => pool.tracks), ...globalFallback];
        const discovery = discoveryPools.flatMap((pool) => pool.tracks);

        const result = buildBlendedQueue({
          config,
          localRegion: region,
          local: feed.tracks,
          crossBorder,
          discovery,
        });

        if (widened) {
          result.notes = [
            `${region.name} has sparse catalog coverage — the blend widened to the global catalog.`,
            ...result.notes,
          ];
          result.widened = true;
        }

        setMix({
          status: result.items.length ? "ready" : feed.failed ? "error" : "empty",
          result,
          feed,
          error: result.items.length
            ? null
            : feed.failed
              ? "Could not reach the regional catalog. Check your connection and retry."
              : "No playable tracks were returned for this blend.",
          builtFor: regionKey,
        });
      } catch (err) {
        if (stale()) return;
        setMix({
          status: "error",
          result: null,
          feed: null,
          error: err instanceof Error ? err.message : "Could not build the cross-border mix.",
          builtFor: regionKey,
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [region, regionKey, partnerKey, config, discoveryRegions, partners, retryToken]);

  const retryMix = useCallback(() => setRetryToken((t) => t + 1), []);

  // Analytics: local vs cross-border listening share, stored on this device.
  useEffect(() => {
    const origin = currentTrack?.origin;
    if (!origin) return;
    setStats((prev) => {
      const isLocal = origin.country === region.code && origin.kind === "local";
      const next: RegionPlayStats = {
        local: prev.local + (isLocal ? 1 : 0),
        crossBorder: prev.crossBorder + (!isLocal && origin.kind !== "discovery" ? 1 : 0),
        discovery: prev.discovery + (origin.kind === "discovery" ? 1 : 0),
      };
      try {
        localStorage.setItem(STATS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    // Intentionally only on track change: repeated renders of one track must not count twice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrack?.id]);

  const playMix = useCallback(() => {
    const items: BlendedQueueItem[] = mix.result?.items ?? [];
    if (!items.length) {
      toast("The cross-border mix is still loading");
      return;
    }
    const label =
      regionSource === "default"
        ? "Global discovery mix"
        : `${region.name} × ${partners.map((p) => p.code).join(" · ")}`;
    playTracks(
      items.map((item) => item.track),
      0,
      `${label} · cross-border mix`
    );
  }, [mix.result, playTracks, partners, region.name, regionSource, toast]);

  const playBlend = useCallback(
    (target: RegionProfile) => {
      setRegion(target.code);
      toast(`Home region set to ${target.name}`);
    },
    [setRegion, toast]
  );

  const clearStats = useCallback(() => {
    setStats(EMPTY_REGION_STATS);
    try {
      localStorage.removeItem(STATS_KEY);
    } catch {
      /* ignore */
    }
    toast("Regional listening stats cleared");
  }, [toast]);

  const value = useMemo<GeoMixContextValue>(
    () => ({
      region,
      regionSource,
      detectedCountry: detection.detection?.country ?? null,
      detectionSource: detection.detection?.source ?? null,
      detectionStatus: detection.status,
      detectionError: detection.error,
      detectionOffline: detection.offline,
      autoDetect: prefs.autoDetect,
      setAutoDetect,
      setRegion,
      refreshDetection: detection.refresh,
      partners,
      discoveryRegions,
      config,
      setPreset,
      togglePartner,
      mix,
      retryMix,
      playMix,
      playBlend,
      feed: mix.feed,
      stats,
      share: regionShare(stats),
      clearStats,
    }),
    [
      region,
      regionSource,
      detection.detection?.country,
      detection.detection?.source,
      detection.status,
      detection.error,
      detection.offline,
      detection.refresh,
      prefs.autoDetect,
      setAutoDetect,
      setRegion,
      partners,
      discoveryRegions,
      config,
      setPreset,
      togglePartner,
      mix,
      retryMix,
      playMix,
      playBlend,
      stats,
      clearStats,
    ]
  );

  return <GeoMixContext.Provider value={value}>{children}</GeoMixContext.Provider>;
}
