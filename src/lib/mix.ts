import type {
  BlendPresetId,
  BlendedQueueItem,
  CrossBorderMixConfig,
  RegionProfile,
  Track,
  TrackOrigin,
} from "../types";
import { partnerProfiles, regionByCode } from "./regions";

/**
 * Cross-border mix engine — pure functions only.
 *
 * The engine never fetches. It receives already-tagged pools (local, partner,
 * discovery) plus a config, and returns a deterministic, smooth queue. That
 * separation is what makes the blending testable and keeps network concerns in
 * `regionCatalog.ts`.
 */

export interface BlendPreset {
  id: BlendPresetId;
  label: string;
  short: string;
  local: number;
  cross: number;
  discovery: number;
  hint: string;
}

export const BLEND_PRESETS: BlendPreset[] = [
  {
    id: "local-heavy",
    label: "Local heavy",
    short: "80 / 20",
    local: 0.8,
    cross: 0.2,
    discovery: 0,
    hint: "80% local · 20% cross-border",
  },
  {
    id: "balanced",
    label: "Balanced",
    short: "50 / 50",
    local: 0.5,
    cross: 0.5,
    discovery: 0,
    hint: "50% local · 50% cross-border",
  },
  {
    id: "discovery",
    label: "Discovery",
    short: "Explore",
    local: 0.2,
    cross: 0.2,
    discovery: 0.6,
    hint: "60% unfamiliar regions · 20% local",
  },
];

export function presetById(id: BlendPresetId): BlendPreset {
  return BLEND_PRESETS.find((p) => p.id === id) ?? BLEND_PRESETS[1];
}

/** Sum-safe config for a region and preset. */
export function mixConfigFor(
  region: RegionProfile,
  presetId: BlendPresetId = "balanced",
  partnerCountries?: string[]
): CrossBorderMixConfig {
  const preset = presetById(presetId);
  const partners = (partnerCountries ?? partnerProfiles(region).map((p) => p.code)).slice(0, 4);
  return {
    preset: preset.id,
    localShare: preset.local,
    crossBorderShare: preset.cross,
    discoveryShare: preset.discovery,
    partnerCountries: partners,
    matchGenre: true,
    matchMood: true,
    matchTempo: true,
    size: 24,
  };
}

/* ---------------------------------------------------------------- dedupe */

const FEATURING = /\s*[([]\s*(feat|ft|featuring|with)\b[^)\]]*[)\]]/gi;
const NOISE = /\s*[-–—]\s*(remaster(ed)?|single version|album version|radio edit|deluxe|bonus track|explicit|clean)\b.*$/i;
const TOPIC = /\s*[-–—]\s*topic\s*$/i;
const OFFICIAL = /\s*[([ ]\s*(official\s*(music\s*)?video|official\s*audio|official\s*lyric\s*video|lyrics?\s*video|lyric\s*video|visuali[sz]er|audio|video|topic)\s*[)\]]\s*$/i;

/** Normalised fingerprint: title + primary artist, case/punctuation free. */
export function trackFingerprint(track: Pick<Track, "title" | "artist">): string {
  const clean = (value: string) =>
    value
      .toLowerCase()
      .replace(FEATURING, " ")
      .replace(NOISE, " ")
      .replace(TOPIC, " ")
      .replace(OFFICIAL, " ")
      .replace(/\b(feat|ft|featuring)\b/g, " ")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const title = clean(track.title);
  const artist = clean(track.artist.split(/\s*(?:,|&|feat\.?|ft\.?|x)\s*/i)[0] ?? track.artist);
  return `${title}::${artist}`;
}

export interface DedupeResult<T extends Track> {
  tracks: T[];
  removed: number;
}

/** Remove duplicate recordings across pools, keeping the first occurrence. */
export function dedupeTracks<T extends Track>(pools: T[][]): DedupeResult<T> {
  const ids = new Set<string>();
  const fingerprints = new Set<string>();
  const out: T[] = [];
  let removed = 0;
  for (const pool of pools) {
    for (const track of pool) {
      const fingerprint = trackFingerprint(track);
      if (ids.has(track.id) || fingerprints.has(fingerprint)) {
        removed += 1;
        continue;
      }
      ids.add(track.id);
      fingerprints.add(fingerprint);
      out.push(track);
    }
  }
  return { tracks: out, removed };
}

/* ------------------------------------------------------------- cohesion */

const FAMILY_RULES: [string, string[]][] = [
  ["hip hop", ["hip hop", "hip-hop", "rap", "drill", "trap", "grime", "hiplife", "k-rap"]],
  ["rnb", ["r&b", "rnb", "soul", "neo soul"]],
  ["pop", ["pop", "mandopop", "t-pop", "v-pop", "k-pop", "j-pop", "opm", "schlager"]],
  ["rock", ["rock", "metal", "punk", "grunge", "shoegaze", "britpop", "indie rock"]],
  ["electronic", ["electronic", "electronica", "house", "techno", "edm", "dance", "trance", "disco", "synth"]],
  ["latin", ["latin", "reggaeton", "cumbia", "salsa", "bachata", "tango", "vallenato", "corrido", "banda"]],
  ["afrobeats", ["afrobeat", "afrobeats", "afro fusion", "amapiano", "gqom", "highlife", "benga", "gengetone"]],
  ["folk", ["folk", "country", "acoustic", "benga", "fado", "gnawa", "qawwali", "sertanejo", "mpb"]],
  ["indie", ["indie", "alternative", "dream pop", "lo-fi", "lofi", "bedroom"]],
  ["arabic", ["arabic", "khaleeji", "mahraganat", "raï", "rai", "arab pop"]],
  ["bollywood", ["bollywood", "desi", "punjabi", "filmi", "indian pop"]],
  ["jazz", ["jazz", "bossa", "swing", "fusion"]],
  ["classical", ["classical", "orchestra", "piano", "opera"]],
];

export function genreFamilies(track: Pick<Track, "genre" | "title" | "artist">): string[] {
  const haystack = `${track.genre ?? ""} ${track.title} ${track.artist}`.toLowerCase();
  const families = new Set<string>();
  for (const [family, keywords] of FAMILY_RULES) {
    if (keywords.some((keyword) => haystack.includes(keyword))) families.add(family);
  }
  return [...families];
}

const TEMPO_ORDER: Record<RegionProfile["tempo"], number> = { slow: 0, mid: 1, upbeat: 2 };

/**
 * How comfortably a cross-border track sits beside the home catalog, 0–1.
 * Built from real signals the catalog gives us (genre taxonomy, country scene
 * profile, release decade) — the catalog has no BPM field, so "tempo" is the
 * region's rhythmic character rather than a measured value. Labelled as such
 * in the UI; never presented as acoustic analysis.
 */
export function cohesionScore(
  local: RegionProfile,
  partner: RegionProfile,
  track: Track,
  opts: Pick<CrossBorderMixConfig, "matchGenre" | "matchMood" | "matchTempo">
): number {
  let score = 0.25;
  let weight = 0.25;

  if (opts.matchGenre) {
    const trackFamilies = genreFamilies(track);
    const localFamilies = new Set(local.genres.map((g) => g.toLowerCase()));
    const partnerFamilies = new Set(partner.genres.map((g) => g.toLowerCase()));
    const sharedLocal = trackFamilies.filter(
      (family) => localFamilies.has(family) || local.genres.some((g) => g.includes(family))
    ).length;
    const sharedPartner = trackFamilies.filter(
      (family) => partnerFamilies.has(family) || partner.genres.some((g) => g.includes(family))
    ).length;
    score += Math.min(1, sharedLocal / 2) * 0.5;
    score += Math.min(1, sharedPartner / 2) * 0.1;
    weight += 0.6;
  }

  if (opts.matchMood) {
    const sharedMoods = partner.moods.filter((mood) => local.moods.includes(mood)).length;
    score += Math.min(1, sharedMoods / 2) * 0.18;
    weight += 0.18;
  }

  if (opts.matchTempo) {
    const distance = Math.abs(TEMPO_ORDER[local.tempo] - TEMPO_ORDER[partner.tempo]);
    score += distance === 0 ? 0.12 : distance === 1 ? 0.06 : 0;
    weight += 0.12;
  }

  return Math.max(0, Math.min(1, Number((score / weight).toFixed(2))));
}

/* -------------------------------------------------------------- blending */

export interface BlendOptions {
  config: CrossBorderMixConfig;
  localRegion: RegionProfile;
  /** Pools arrive already tagged; partner pools are ordered freely. */
  local: Track[];
  crossBorder: Track[];
  discovery: Track[];
}

export interface BlendResult {
  items: BlendedQueueItem[];
  counts: Record<TrackOrigin["kind"], number>;
  targetLocalShare: number;
  actualLocalShare: number;
  deduped: number;
  /** The local storefront could not fill its quota, so the blend widened. */
  widened: boolean;
  notes: string[];
  totalAvailable: number;
}

interface GroupPool {
  group: TrackOrigin["kind"];
  weight: number;
  quota: number;
  tracks: Track[];
  assigned: number;
  cursor: number;
}

/**
 * Build a queue that alternates groups smoothly instead of in blocks.
 *
 * Uses a weighted deficit scheduler: at every slot the group furthest behind
 * its target share wins, with a guard that avoids two slots of the same group
 * back to back while another group is still owed slots. That yields e.g.
 * local, cross, local, local, cross … for 80/20 instead of 19 locals then 5.
 */
export function buildBlendedQueue(options: BlendOptions): BlendResult {
  const { config, localRegion } = options;
  const targetSize = Math.max(4, Math.min(60, Math.round(config.size)));
  const notes: string[] = [];

  const dedupedLocal = dedupeTracks([options.local]).tracks;
  const dedupedCross = dedupeTracks([options.crossBorder]).tracks;
  const dedupedDiscovery = dedupeTracks([options.discovery]).tracks;

  const seen = new Set<string>();
  const takeUnique = (tracks: Track[]) =>
    tracks.filter((track) => {
      const fingerprint = trackFingerprint(track);
      if (seen.has(fingerprint)) return false;
      seen.add(fingerprint);
      return true;
    });

  const localPool = takeUnique(dedupedLocal);
  const crossPool = takeUnique(dedupedCross);
  const discoveryPool = takeUnique(dedupedDiscovery);

  const deduped =
    options.local.length + options.crossBorder.length + options.discovery.length -
    (localPool.length + crossPool.length + discoveryPool.length);

  const weights: Record<TrackOrigin["kind"], number> = {
    local: Math.max(0, config.localShare),
    "cross-border": Math.max(0, config.crossBorderShare),
    discovery: Math.max(0, config.discoveryShare),
  };
  const weightTotal = weights.local + weights["cross-border"] + weights.discovery || 1;

  const quotas: Record<TrackOrigin["kind"], number> = {
    local: Math.round((weights.local / weightTotal) * targetSize),
    "cross-border": Math.round((weights["cross-border"] / weightTotal) * targetSize),
    discovery: 0,
  };
  quotas.discovery = Math.max(0, targetSize - quotas.local - quotas["cross-border"]);

  // Cohesion ranking for partner pools: closest scenes first, so the blend
  // starts cohesive and only reaches further out as the pool is consumed.
  const partnerFor = (track: Track): RegionProfile =>
    regionByCode(track.origin?.country) ?? localRegion;
  const cohesionFor = (track: Track) =>
    cohesionScore(localRegion, partnerFor(track), track, config);
  const rankByCohesion = (tracks: Track[]) =>
    [...tracks].sort((a, b) => cohesionFor(b) - cohesionFor(a));

  const pools: GroupPool[] = [
    { group: "local", weight: weights.local / weightTotal, quota: quotas.local, tracks: localPool, assigned: 0, cursor: 0 },
    {
      group: "cross-border",
      weight: weights["cross-border"] / weightTotal,
      quota: quotas["cross-border"],
      tracks: rankByCohesion(crossPool),
      assigned: 0,
      cursor: 0,
    },
    {
      group: "discovery",
      weight: weights.discovery / weightTotal,
      quota: quotas.discovery,
      tracks: rankByCohesion(discoveryPool),
      assigned: 0,
      cursor: 0,
    },
  ];

  for (const pool of pools) {
    if (pool.quota > 0 && pool.tracks.length < pool.quota) {
      notes.push(
        `${pool.group === "local" ? localRegion.name : "The partner catalog"} returned ${pool.tracks.length} of ${pool.quota} tracks needed.`
      );
    }
  }

  const items: BlendedQueueItem[] = [];
  let previous: TrackOrigin["kind"] | null = null;
  const totalSlots = targetSize;

  while (items.length < totalSlots) {
    const available = pools.filter((pool) => pool.cursor < pool.tracks.length);
    if (!available.length) break;

    let choice: GroupPool | null = null;
    let bestDeficit = -Infinity;
    for (const pool of available) {
      const target = pool.weight * (items.length + 1);
      const deficit = target - pool.assigned;
      const isRepeat = pool.group === previous;
      // Nudge repeats down but never make them impossible.
      const adjusted = deficit - (isRepeat ? 0.34 : 0);
      if (adjusted > bestDeficit) {
        bestDeficit = adjusted;
        choice = pool;
      }
    }
    if (!choice) break;

    const track = choice.tracks[choice.cursor];
    choice.cursor += 1;
    choice.assigned += 1;
    previous = choice.group;

    const origin = track.origin;
    if (!origin) continue;
    items.push({
      track,
      origin,
      group: choice.group,
      slot: items.length,
      weight: Number(choice.weight.toFixed(3)),
      cohesion: choice.group === "local" ? 1 : cohesionFor(track),
    });
  }

  const counts: Record<TrackOrigin["kind"], number> = {
    local: items.filter((i) => i.group === "local").length,
    "cross-border": items.filter((i) => i.group === "cross-border").length,
    discovery: items.filter((i) => i.group === "discovery").length,
  };
  const total = items.length || 1;
  const actualLocalShare = Number((counts.local / total).toFixed(2));
  const widened = localPool.length < quotas.local;

  if (widened && counts.local < quotas.local) {
    notes.push(`Blend widened: ${counts.local} local tracks instead of ${quotas.local}.`);
  }
  if (!localPool.length) notes.push("No local tracks were available in this storefront.");

  return {
    items,
    counts,
    targetLocalShare: Number((weights.local / weightTotal).toFixed(2)),
    actualLocalShare,
    deduped,
    widened,
    notes: [...new Set(notes)],
    totalAvailable: localPool.length + crossPool.length + discoveryPool.length,
  };
}

/* ------------------------------------------------------------- analytics */

export interface RegionPlayStats {
  local: number;
  crossBorder: number;
  discovery: number;
}

export const EMPTY_REGION_STATS: RegionPlayStats = { local: 0, crossBorder: 0, discovery: 0 };

export function regionShare(stats: RegionPlayStats) {
  const total = stats.local + stats.crossBorder + stats.discovery;
  return {
    total,
    local: total ? stats.local / total : 0,
    crossBorder: total ? stats.crossBorder / total : 0,
    discovery: total ? stats.discovery / total : 0,
  };
}

export function blendLabel(config: CrossBorderMixConfig): string {
  const pct = (value: number) => `${Math.round(value * 100)}%`;
  if (config.preset === "discovery") {
    return `${pct(config.discoveryShare)} discovery · ${pct(config.localShare)} local`;
  }
  return `${pct(config.localShare)} local · ${pct(config.crossBorderShare)} cross-border`;
}
