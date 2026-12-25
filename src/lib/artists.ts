import type { Track } from "../types";

/** Credit markers that separate two artists: "feat.", "ft.", "with", "vs". */
const CREDIT_SPLIT = /\s+(?:feat(?:uring)?|ft|vs|with)\.?\s+/gi;
/** A lowercase "x" joins two artists. An uppercase X can be part of a name ("Lil Nas X"). */
const ARTIST_X = /\s+(?:x|×)\s+/;
/** Joins two featured names: "A & B", "A + B". */
const GUEST_JOIN = /\s+[&+]\s+/;

/**
 * Split a credit line into each artist.
 * "A feat. B & C" becomes ["A", "B", "C"]. A name without a credit marker is
 * returned whole, and a comma keeps a name together ("Earth, Wind & Fire").
 */
export function splitArtists(raw: string | undefined | null): string[] {
  const text = (raw ?? "").trim();
  if (!text) return [];
  const parts: string[] = [];
  for (const chunk of text.split(CREDIT_SPLIT)) {
    const part = chunk.trim();
    if (!part) continue;
    // One comma can be part of a name ("Earth, Wind & Fire").
    // Three or more comma parts are a list of artists.
    const commaNames = part.split(",").map((n) => n.trim()).filter(Boolean);
    if (commaNames.length >= 3) {
      parts.push(...commaNames.flatMap((n) => n.split(GUEST_JOIN)));
    } else {
      parts.push(...part.split(ARTIST_X).flatMap((p) => p.split(GUEST_JOIN)));
    }
  }
  const seen = new Set<string>();
  const names: string[] = [];
  for (const name of parts.map((n) => n.trim()).filter(Boolean)) {
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  return names;
}

/** True when the credit line names this artist. */
export function creditsArtist(raw: string | undefined | null, name: string): boolean {
  const want = name.trim().toLowerCase();
  if (!want) return false;
  return splitArtists(raw).some((a) => a.toLowerCase() === want);
}

/** One stable follow key for an artist, whatever page or card opened it. */
export function artistKey(name: string | undefined | null): string {
  return (name ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

/** The first name of a credit line. */
export function primaryArtist(raw: string | undefined | null): string {
  return splitArtists(raw)[0] ?? (raw ?? "").trim();
}

/**
 * Each artist of a track, with the track's artist id on the first name only.
 * Every name then opens its own artist page.
 */
export function trackCredits(track: Pick<Track, "artist" | "artistId">): { name: string; id?: string }[] {
  return splitArtists(track.artist).map((name, i) => ({
    name,
    id: i === 0 ? track.artistId : undefined,
  }));
}
