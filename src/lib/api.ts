import type { AlbumRef, ArtistRef, Track } from "../types";
import { primaryArtist } from "./artists";

const ITUNES = "https://itunes.apple.com";
const CACHE_PREFIX = "chaosbit:cache:";
const TTL = 1000 * 60 * 30;

export function artwork(url: string | undefined, size = artworkSize): string {
  if (!url) return "";
  return url.replace(/\/\d+x\d+bb\.(jpg|png)$/i, `/${size}x${size}bb.$1`);
}

/** Requested artwork resolution, driven by the per-network quality profile. */
let artworkSize = 600;
export function setArtworkSize(size: number) {
  artworkSize = Math.max(64, Math.min(1200, size));
}

interface ItunesSong {
  wrapperType?: string;
  kind?: string;
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  collectionId?: number;
  artistId?: number;
  artworkUrl100?: string;
  previewUrl?: string;
  trackTimeMillis?: number;
  primaryGenreName?: string;
  releaseDate?: string;
  trackExplicitness?: string;
}

interface ItunesResponse {
  resultCount: number;
  results: ItunesSong[];
}

function mapSong(r: ItunesSong): Track | null {
  // Audio comes from YouTube, so a song without an Apple preview still counts.
  if (!r.trackName) return null;
  return {
    id: `it_${r.trackId}`,
    title: r.trackName,
    artist: r.artistName ?? "Unknown Artist",
    album: r.collectionName ?? "Unknown Album",
    artwork: artwork(r.artworkUrl100, artworkSize),
    duration: (r.trackTimeMillis ?? 30000) / 1000,
    src: r.previewUrl ?? "",
    genre: r.primaryGenreName,
    year: r.releaseDate ? r.releaseDate.slice(0, 4) : undefined,
    releaseDate: r.releaseDate,
    explicit: r.trackExplicitness === "explicit",
    artistId: r.artistId ? `ar_${r.artistId}` : undefined,
    albumId: r.collectionId ? `al_${r.collectionId}` : undefined,
  };
}

function cacheGet<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at: number; data: T };
    if (Date.now() - parsed.at > TTL) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function cacheSet<T>(key: string, data: T) {
  try {
    const entries = Object.keys(localStorage).filter((k) => k.startsWith(CACHE_PREFIX));
    if (entries.length > 60) entries.slice(0, 20).forEach((k) => localStorage.removeItem(k));
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ at: Date.now(), data }));
  } catch {
    /* quota — ignore */
  }
}

async function getJson(url: string): Promise<ItunesResponse> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return (await res.json()) as ItunesResponse;
}

/**
 * Catalog search. `country` pins the request to an iTunes storefront (ISO
 * 3166-1 alpha-2), which is how regional catalogs and licensing availability
 * are respected — a track that is not sold in that storefront is not returned.
 */
export async function searchTracks(term: string, limit = 30, country?: string, lang?: string): Promise<Track[]> {
  const q = term.trim();
  if (!q) return [];
  const storefront = country && /^[A-Za-z]{2}$/.test(country) ? country.toUpperCase() : undefined;
  const language = lang && /^[A-Za-z]{2,3}$/.test(lang) ? lang.toLowerCase() : undefined;
  const key = `song:${q}:${limit}:${artworkSize}:${storefront ?? "default"}:${language ?? "any"}`;
  const cached = cacheGet<Track[]>(key);
  if (cached) return cached;
  const store = storefront ? `&country=${storefront}` : "";
  const langParam = language ? `&lang=${language}` : "";
  const url = `${ITUNES}/search?term=${encodeURIComponent(q)}&entity=song&limit=${limit}&media=music${store}${langParam}`;
  const data = await getJson(url);
  const tracks = data.results.map(mapSong).filter((t): t is Track => !!t);
  cacheSet(key, tracks);
  return tracks;
}

export async function searchEverything(term: string, country?: string): Promise<{
  tracks: Track[];
  artists: ArtistRef[];
  albums: AlbumRef[];
}> {
  const q = term.trim();
  if (!q) return { tracks: [], artists: [], albums: [] };
  const storefront = country && /^[A-Za-z]{2}$/.test(country) ? country.toUpperCase() : undefined;
  const key = `all:${q}:${artworkSize}:${storefront ?? "default"}`;
  const cached = cacheGet<{ tracks: Track[]; artists: ArtistRef[]; albums: AlbumRef[] }>(key);
  if (cached) return cached;
  const store = storefront ? `&country=${storefront}` : "";
  const url = `${ITUNES}/search?term=${encodeURIComponent(q)}&media=music&limit=40${store}`;
  const data = await getJson(url);
  const tracks: Track[] = [];
  const artists = new Map<string, ArtistRef>();
  const albums = new Map<string, AlbumRef>();
  for (const r of data.results) {
    if (r.wrapperType === "track" || r.kind === "song") {
      const t = mapSong(r);
      if (t) tracks.push(t);
    }
    if (r.wrapperType === "artist" && r.artistId) {
      artists.set(String(r.artistId), {
        id: `ar_${r.artistId}`,
        name: r.artistName ?? "",
        artwork: "",
      });
    }
    if (r.wrapperType === "collection" && r.collectionId) {
      albums.set(String(r.collectionId), {
        id: `al_${r.collectionId}`,
        name: r.collectionName ?? "",
        artist: r.artistName ?? "",
        artwork: artwork(r.artworkUrl100, 300),
      });
    }
  }
  for (const t of tracks) {
    if (t.artistId && !artists.has(t.artistId.replace("ar_", "")) && t.artwork) {
      artists.set(t.artistId.replace("ar_", ""), { id: t.artistId, name: primaryArtist(t.artist), artwork: t.artwork });
    }
    if (t.albumId && !albums.has(t.albumId.replace("al_", "")) && t.artwork) {
      albums.set(t.albumId.replace("al_", ""), { id: t.albumId, name: t.album, artist: t.artist, artwork: t.artwork });
    }
  }
  const result = {
    tracks,
    artists: [...artists.values()].filter((a) => a.name),
    albums: [...albums.values()].filter((a) => a.name),
  };
  cacheSet(key, result);
  return result;
}

/** All playable tracks of an album / artist id. */
export async function lookupTrack(id: string): Promise<Track | null> {
  if (!id.startsWith("it_")) return null;
  const numeric = id.slice(3);
  try {
    const data = await getJson(`${ITUNES}/lookup?id=${numeric}`);
    const song = (data.results ?? []).find((r: any) => r.trackId || r.wrapperType === "track");
    if (!song) return null;
    return mapSong(song as ItunesSong);
  } catch {
    return null;
  }
}

export async function lookupTracks(id: string, limit = 60): Promise<Track[]> {
  const key = `lookup:${id}:${limit}:${artworkSize}`;
  const cached = cacheGet<Track[]>(key);
  if (cached) return cached;
  const numeric = id.replace(/^(al_|ar_)/, "");
  const entity = id.startsWith("ar_") ? "song" : "song";
  const url = `${ITUNES}/lookup?id=${numeric}&entity=${entity}&limit=${limit}`;
  const data = await getJson(url);
  const tracks = data.results.map(mapSong).filter((t): t is Track => !!t);
  cacheSet(key, tracks);
  return tracks;
}

export interface GenreRow {
  id: string;
  title: string;
  subtitle: string;
  terms: string[];
}

export const GENRE_ROWS: GenreRow[] = [
  { id: "electronic", title: "Electronic Orbit", subtitle: "Synths drifting through the void", terms: ["electronic", "house", "synthwave"] },
  { id: "hiphop", title: "Gravity Defied", subtitle: "Low end with high altitude", terms: ["hip hop hits", "rap"] },
  { id: "pop", title: "Star Cluster Pop", subtitle: "Bright melodies, brighter stars", terms: ["pop hits", "top pop"] },
  { id: "rnb", title: "Midnight R&B", subtitle: "Slow orbits, warm light", terms: ["rnb", "soul"] },
  { id: "rock", title: "Supernova Rock", subtitle: "Loud enough to bend spacetime", terms: ["rock classics", "alternative rock"] },
  { id: "indie", title: "Nebula Indie", subtitle: "Homegrown sound from far away", terms: ["indie", "dream pop"] },
  { id: "lofi", title: "Deep Space Lofi", subtitle: "For floating, not landing", terms: ["lofi beats", "chillhop"] },
  { id: "jazz", title: "Cosmic Jazz", subtitle: "Improvisation at light speed", terms: ["jazz", "nu jazz"] },
];

export interface TopArtist {
  id: string;
  name: string;
  artwork: string;
  /** Only set when the catalog returns a listener count. */
  subscribers?: number;
}

/** Kept for the session so switching screens does not refetch the list. */
let topArtistsSession: TopArtist[] | null = null;
let topArtistsSessionKey = "";

/**
 * Top artists.
 *
 * The catalog has no top-artists endpoint, so the list is built from the
 * artists behind the chart rows it already returns: the rows are counted per
 * artist and the most frequent names win. Nothing is hardcoded.
 */
export async function loadTopArtists(limit = 10, country?: string): Promise<TopArtist[]> {
  const sessionKey = `${country ?? "default"}:${limit}`;
  if (topArtistsSession && topArtistsSessionKey === sessionKey && topArtistsSession.length) {
    return topArtistsSession.slice(0, limit);
  }
  const rows = await Promise.allSettled([
    searchTracks("top hits", 30, country).then((t) => t),
    searchTracks(GENRE_ROWS[0].terms[0], 24, country).then((t) => t),
  ]);
  const tally = new Map<string, { artist: TopArtist; score: number }>();
  for (const row of rows) {
    if (row.status !== "fulfilled") continue;
    for (const track of row.value) {
      // A featured artist is not the main artist of the song.
      const name = primaryArtist(track.artist);
      if (!name) continue;
      const key = name.toLowerCase();
      const seen = tally.get(key);
      if (seen) {
        seen.score += 1;
        if (!seen.artist.artwork && track.artwork) seen.artist.artwork = track.artwork;
      } else {
        tally.set(key, {
          artist: { id: track.artistId ?? "", name, artwork: track.artwork },
          score: 1,
        });
      }
    }
  }
  const list = [...tally.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.artist);
  if (list.length) {
    topArtistsSession = list;
    topArtistsSessionKey = sessionKey;
  }
  return list;
}

export interface CollectionRef {
  id: string;
  name: string;
  artist: string;
  artwork: string;
  type: string;
  releaseDate?: string;
  trackCount?: number;
}

export interface VideoRef {
  id: string;
  title: string;
  channel: string;
  thumbnail: string;
  kind: "music-video" | "video";
  url?: string;
}

export interface ArtistDetails {
  id: string;
  name: string;
  genre?: string;
  url?: string;
}

export async function lookupArtist(id: string): Promise<ArtistDetails | null> {
  const numeric = id.replace(/^ar_/, "");
  const key = `artist:${numeric}:${artworkSize}`;
  const cached = cacheGet<ArtistDetails | null>(key);
  if (cached !== null) return cached;
  try {
    const url = `${ITUNES}/lookup?id=${numeric}`;
    const data = await getJson(url);
    const r = data.results.find((x: any) => x.wrapperType === "artist") as any;
    if (!r) {
      cacheSet(key, null);
      return null;
    }
    const details: ArtistDetails = {
      id: `ar_${r.artistId}`,
      name: r.artistName ?? "",
      genre: r.primaryGenreName,
      url: r.artistLinkUrl,
    };
    cacheSet(key, details);
    return details;
  } catch {
    return null;
  }
}

/** Find the catalog id of one artist by exact name. */
export async function lookupArtistIdByName(name: string): Promise<string | null> {
  const q = name.trim();
  if (!q) return null;
  const key = `artistName:${q.toLowerCase()}`;
  const cached = cacheGet<string | null>(key);
  if (cached) return cached;
  try {
    const data = await getJson(`${ITUNES}/search?term=${encodeURIComponent(q)}&entity=musicArtist&limit=10`);
    const want = q.toLowerCase();
    const hit = (data.results ?? []).find((r: any) => String(r.artistName ?? "").trim().toLowerCase() === want);
    const id = hit?.artistId ? `ar_${hit.artistId}` : null;
    cacheSet(key, id);
    return id;
  } catch {
    return null;
  }
}

export async function lookupCollections(artistId: string, limit = 50): Promise<CollectionRef[]> {
  const numeric = artistId.replace(/^ar_/, "");
  const key = `cols:${numeric}:${limit}:${artworkSize}`;
  const cached = cacheGet<CollectionRef[]>(key);
  if (cached) return cached;
  try {
    const url = `${ITUNES}/lookup?id=${numeric}&entity=album&limit=${limit}`;
    const data = await getJson(url);
    const cols: CollectionRef[] = data.results
      .filter((r: any) => r.wrapperType === "collection")
      .map((r: any) => ({
        id: `al_${r.collectionId}`,
        name: r.collectionName ?? "",
        artist: r.artistName ?? "",
        artwork: artwork(r.artworkUrl100, 300),
        type: r.collectionType ?? "Album",
        releaseDate: r.releaseDate,
        trackCount: r.trackCount,
      }));
    cacheSet(key, cols);
    return cols;
  } catch {
    return [];
  }
}

export async function lookupVideos(artistId: string, limit = 20): Promise<VideoRef[]> {
  const numeric = artistId.replace(/^ar_/, "");
  const key = `vids:${numeric}:${limit}`;
  const cached = cacheGet<VideoRef[]>(key);
  if (cached) return cached;
  try {
    const url = `${ITUNES}/lookup?id=${numeric}&entity=musicVideo&limit=${limit}`;
    const data = await getJson(url);
    const vids: VideoRef[] = data.results
      .filter((r: any) => r.wrapperType === "track")
      .map((r: any) => ({
        id: String(r.trackId),
        title: r.trackName ?? "",
        channel: r.artistName ?? "",
        thumbnail: artwork(r.artworkUrl100, 300),
        kind: r.kind === "music-video" ? "music-video" : "video",
        url: r.trackViewUrl,
      }));
    cacheSet(key, vids);
    return vids;
  } catch {
    return [];
  }
}

export async function loadGenreRow(row: GenreRow, limit = 20): Promise<Track[]> {
  const key = `genre:${row.id}:${limit}:${artworkSize}`;
  const cached = cacheGet<Track[]>(key);
  if (cached) return cached;
  const results = await Promise.allSettled(row.terms.map((t) => searchTracks(t, Math.ceil(limit / row.terms.length) + 4)));
  const seen = new Set<string>();
  const merged: Track[] = [];
  for (const r of results) {
    if (r.status !== "fulfilled") continue;
    for (const t of r.value) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      merged.push(t);
      if (merged.length >= limit) break;
    }
  }
  cacheSet(key, merged);
  return merged;
}
