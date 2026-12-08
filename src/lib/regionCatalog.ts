import type { RegionProfile, Track, TrackOrigin } from "../types";
import { searchTracks } from "./api";

/**
 * Regional catalog access.
 *
 * Everything routes through the official catalog search, pinned to the region's
 * own storefront. That is what makes the feed "local": a track that is not
 * licensed/sold in that country's storefront simply is not returned, so the
 * availability filter is a property of the request rather than a post-filter.
 *
 * No ranking data is invented. A lane is a storefront search for the region's
 * scenes, labelled as such in the UI.
 */

export type TrackGroup = TrackOrigin["kind"];

interface LaneDefinition {
  id: "trending" | "new" | "charts" | "curated";
  title: (region: RegionProfile) => string;
  subtitle: (region: RegionProfile) => string;
  terms: (region: RegionProfile) => string[];
}

export const REGION_LANES: LaneDefinition[] = [
  {
    id: "trending",
    title: (r) => (r.code === "XX" ? "Trending worldwide" : `Trending in ${r.name}`),
    subtitle: (r) =>
      r.code === "XX"
        ? `Popular ${r.scenes[0]} from the default storefront`
        : `Popular ${r.scenes[0]} and more from the ${r.code} storefront`,
    terms: (r) => [r.scenes[0], `${r.scenes[0]} hits`],
  },
  {
    id: "new",
    title: (r) => (r.code === "XX" ? "New worldwide" : `New in ${r.name}`),
    subtitle: () => "Latest releases surfaced in this storefront",
    terms: (r) => [`${r.scenes[0]} 2025`, `${r.scenes[0]} new`],
  },
  {
    id: "charts",
    title: (r) => (r.code === "XX" ? "Worldwide charts" : `${r.name} charts`),
    subtitle: (r) => `Biggest ${r.scenes[0]} searches right now`,
    terms: (r) => [r.scenes[0], r.scenes[1] ?? r.scenes[0]],
  },
  {
    id: "curated",
    title: (r) => (r.code === "XX" ? "Curated worldwide" : `${r.name} curated`),
    subtitle: (r) => `A hand-built lane of ${r.genres.slice(0, 2).join(" + ")}`,
    terms: (r) => [r.scenes[1] ?? r.scenes[0], `${r.name} music`],
  },
];

/** Attach origin metadata to a raw catalog track. */
export function tagTrack(track: Track, region: RegionProfile, kind: TrackGroup, scene?: string): Track {
  return {
    ...track,
    origin: {
      country: region.code,
      countryName: region.name,
      flag: region.flag,
      region: region.region,
      scene: scene ?? region.scenes[0] ?? region.genres[0] ?? "Regional",
      kind,
    },
  };
}

const storefrontFor = (region: RegionProfile) => (region.code === "XX" ? undefined : region.code);

async function searchLane(region: RegionProfile, terms: string[], limit: number): Promise<Track[]> {
  const perTerm = Math.max(6, Math.ceil(limit / Math.max(1, terms.length)) + 4);
  const results = await Promise.allSettled(
    terms.map((term) => searchTracks(term, perTerm, storefrontFor(region)))
  );
  const out: Track[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < results.length; i += 1) {
    const result = results[i];
    if (result.status !== "fulfilled") continue;
    for (const track of result.value) {
      const fingerprint = `${track.title}::${track.artist}`.toLowerCase();
      if (seen.has(fingerprint)) continue;
      seen.add(fingerprint);
      out.push(tagTrack(track, region, "local", terms[i] ?? region.scenes[0]));
      if (out.length >= limit) return out;
    }
  }
  return out;
}

export interface RegionLane {
  id: LaneDefinition["id"];
  title: string;
  subtitle: string;
  tracks: Track[];
}

export interface RegionFeed {
  region: RegionProfile;
  lanes: RegionLane[];
  /** Flat pool for blending, deduplicated across lanes. */
  tracks: Track[];
  /** True when the storefront returned noticeably less than asked for. */
  sparse: boolean;
  failed: boolean;
}

/**
 * Load the primary country feed: trending, new, charts and a curated lane,
 * all from the region's storefront.
 */
export async function loadRegionFeed(region: RegionProfile, perLane = 14): Promise<RegionFeed> {
  const lanes: RegionLane[] = [];
  let failures = 0;

  for (const lane of REGION_LANES) {
    try {
      const tracks = await searchLane(region, lane.terms(region), perLane);
      if (tracks.length) {
        lanes.push({ id: lane.id, title: lane.title(region), subtitle: lane.subtitle(region), tracks });
      } else {
        failures += 1;
      }
    } catch {
      failures += 1;
    }
  }

  const seen = new Set<string>();
  const tracks: Track[] = [];
  for (const lane of lanes) {
    for (const track of lane.tracks) {
      const fingerprint = `${track.title}::${track.artist}`.toLowerCase();
      if (seen.has(fingerprint)) continue;
      seen.add(fingerprint);
      tracks.push(track);
    }
  }

  return {
    region,
    lanes,
    tracks,
    sparse: tracks.length < perLane * REGION_LANES.length * 0.35,
    failed: lanes.length === 0,
  };
}

export interface PartnerPool {
  region: RegionProfile;
  tracks: Track[];
  failed: boolean;
}

/**
 * Tracks for one partner country. `group` decides the badge (cross-border
 * versus Discovery Mode) and is carried on every track's origin.
 */
export async function loadPartnerPool(
  region: RegionProfile,
  group: "cross-border" | "discovery",
  limit = 12
): Promise<PartnerPool> {
  const terms = region.scenes.slice(0, 2);
  try {
    const tracks = await searchLane(
      region,
      terms.length ? terms : [`${region.name} music`],
      limit
    );
    return {
      region,
      tracks: tracks.map((track) => tagTrack(track, region, group, track.origin?.scene)),
      failed: false,
    };
  } catch {
    return { region, tracks: [], failed: true };
  }
}
