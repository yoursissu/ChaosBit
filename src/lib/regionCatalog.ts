import type { RegionProfile, Track } from "../types";
import { GENRE_ROWS, searchTracks } from "./api";
import { REGION_PROFILES } from "./regions";

/**
 * Regional feed.
 *
 * Every request carries the detected country as the catalogue's storefront
 * parameter (`country=…`) plus a language (`lang=…`) where it applies, so the
 * region decides what the API returns. Nothing here is a hardcoded song list,
 * and no lane title names a country — the region is a request parameter only.
 */

export const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  hi: "Hindi",
  pa: "Punjabi",
  bn: "Bengali",
  ta: "Tamil",
  te: "Telugu",
  mr: "Marathi",
  gu: "Gujarati",
  kn: "Kannada",
  ml: "Malayalam",
  ur: "Urdu",
  bho: "Bhojpuri",
  as: "Assamese",
  or: "Odia",
  sa: "Sanskrit",
  ne: "Nepali",
  si: "Sinhala",
  id: "Indonesian",
  ms: "Malay",
  th: "Thai",
  vi: "Vietnamese",
  ko: "Korean",
  ja: "Japanese",
  zh: "Mandarin",
  es: "Spanish",
  pt: "Portuguese",
  fr: "French",
  de: "German",
  it: "Italian",
  ar: "Arabic",
  tr: "Turkish",
  ru: "Russian",
  sw: "Swahili",
  af: "Afrikaans",
  yo: "Yoruba",
  ha: "Hausa",
  ig: "Igbo",
  am: "Amharic",
  nl: "Dutch",
  pl: "Polish",
  sv: "Swedish",
  no: "Norwegian",
  da: "Danish",
  fi: "Finnish",
  he: "Hebrew",
  fa: "Persian",
  el: "Greek",
  cs: "Czech",
  hu: "Hungarian",
  ro: "Romanian",
  uk: "Ukrainian",
  tl: "Filipino",
  fil: "Filipino",
};

export function profileFor(code: string | null | undefined): RegionProfile | null {
  if (!code) return null;
  return REGION_PROFILES.find((r) => r.code === code.toUpperCase()) ?? null;
}

export function languageName(code: string): string {
  return LANGUAGE_NAMES[code] ?? code.toUpperCase();
}

export interface RegionLane {
  id: string;
  title: string;
  subtitle: string;
  tracks: Track[];
}

export interface RegionFeed {
  lanes: RegionLane[];
  failed: boolean;
  /** True when this came from the device cache (offline or upsteam down). */
  cached: boolean;
}

const FEED_CACHE_KEY = "chaosbit:regionfeed:v2";
const FEED_TTL = 6 * 60 * 60 * 1000;

function readCache(code: string): RegionFeed | null {
  try {
    const raw = localStorage.getItem(`${FEED_CACHE_KEY}:${code}`);
    if (!raw) return null;
    return JSON.parse(raw) as RegionFeed;
  } catch {
    return null;
  }
}

function writeCache(code: string, feed: RegionFeed) {
  try {
    const payload = JSON.stringify(feed);
    if (payload.length > 1_800_000) return;
    localStorage.setItem(`${FEED_CACHE_KEY}:${code}`, payload);
  } catch {
    /* quota */
  }
}

function dedupe(tracks: Track[]): Track[] {
  const seen = new Set<string>();
  const out: Track[] = [];
  for (const track of tracks) {
    const key = `${track.title}::${track.artist}`.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(track);
  }
  return out;
}

async function lane(
  id: string,
  title: string,
  subtitle: string,
  country: string | undefined,
  searches: { term: string; lang?: string }[],
  limit: number
): Promise<RegionLane | null> {
  const per = Math.max(6, Math.ceil(limit / Math.max(1, searches.length)) + 4);
  const results = await Promise.allSettled(
    searches.map((s) => searchTracks(s.term, per, country, s.lang))
  );
  const tracks: Track[] = [];
  for (const result of results) {
    if (result.status === "fulfilled") tracks.push(...result.value);
  }
  const unique = dedupe(tracks).slice(0, limit);
  if (!unique.length) return null;
  return { id, title, subtitle, tracks: unique };
}

/**
 * Build the feed for a profile. India, for example, asks for Hindi, Punjabi,
 * Bengali, Tamil and Telugu lanes from the Indian storefront; a country with
 * no profile falls back to the global catalogue.
 */
export async function loadRegionFeed(region: RegionProfile | null, perLane = 16): Promise<RegionFeed> {
  const code = region?.code && region.code !== "XX" ? region.code : undefined;
  const scenes = region?.scenes?.length ? region.scenes : ["pop hits", "hip hop"];
  const languages = (region?.languages ?? []).filter((l) => l !== "en").slice(0, 5);
  const mixes = (region?.scenes ?? []).slice(0, 2);

  const jobs: Promise<RegionLane | null>[] = [
    lane("trending", "Trending", "Popular right now", code, [
      { term: `${scenes[0]} hits` },
      { term: `${scenes[0]} 2026` },
    ], perLane),
    lane("top", "Top songs", "The biggest songs this week", code, [
      { term: "top hits" },
      { term: scenes[0] },
      { term: scenes[1] ?? scenes[0] },
    ], perLane),
    lane("new", "New releases", "Fresh music this week", code, [
      { term: `${scenes[0]} new releases 2026` },
      { term: "new music" },
    ], perLane),
    ...languages.map((lang) =>
      lane(
        `lang-${lang}`,
        languageName(lang),
        "Popular in your language",
        code,
        [
          { term: `${languageName(lang)} hits`, lang },
          { term: `${scenes[0]} ${languageName(lang)}`, lang },
        ],
        perLane
      )
    ),
    ...mixes.map((scene) =>
      lane(`mix-${scene}`, `${scene.replace(/\b\w/g, (c) => c.toUpperCase())} mix`, "Made for your region", code, [
        { term: `${scene} mix` },
        { term: `${scene} playlist` },
      ], perLane)
    ),
  ];

  const settled = await Promise.allSettled(jobs);
  const lanes: RegionLane[] = [];
  for (const item of settled) {
    if (item.status === "fulfilled" && item.value) lanes.push(item.value);
  }

  if (!lanes.length) {
    const cached = code ? readCache(code) : null;
    if (cached?.lanes?.length) return { ...cached, cached: true };
    const globalLanes = await loadGlobalFeed(perLane);
    return { lanes: globalLanes, failed: globalLanes.length === 0, cached: false };
  }

  const feed: RegionFeed = { lanes, failed: false, cached: false };
  if (code) writeCache(code, feed);
  return feed;
}

/** The global catalogue, used when no region could be detected. */
async function loadGlobalFeed(perLane: number): Promise<RegionLane[]> {
  const out: RegionLane[] = [];
  for (const row of GENRE_ROWS.slice(0, 6)) {
    const results = await Promise.allSettled(row.terms.map((t) => searchTracks(t, Math.ceil(perLane / row.terms.length) + 3)));
    const tracks: Track[] = [];
    for (const r of results) if (r.status === "fulfilled") tracks.push(...r.value);
    const unique = dedupe(tracks).slice(0, perLane);
    if (unique.length) out.push({ id: row.id, title: row.title, subtitle: row.subtitle, tracks: unique });
  }
  return out;
}

export { FEED_TTL as REGION_FEED_TTL };
