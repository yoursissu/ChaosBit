/** Where a track comes from, attached when a regional catalog loads it. */
export interface TrackOrigin {
  /** ISO 3166-1 alpha-2, e.g. "NG". Never an IP or any network identifier. */
  country: string;
  countryName: string;
  flag: string;
  region: string;
  /** The local scene the track was surfaced from, e.g. "Afrobeats". */
  scene: string;
  kind: "local" | "cross-border" | "discovery";
}

export interface Track {
  id: string;
  /** Present only for tracks loaded through a regional catalog. */
  origin?: TrackOrigin;
  title: string;
  artist: string;
  album: string;
  artwork: string;
  duration: number;
  src: string;
  /** When this track was liked, in ms. Present only after liking. */
  likedAt?: number;
  /** User id of who added this track to a shared playlist. */
  addedBy?: string;
  /** Display name of who added this track to a shared playlist. */
  addedByName?: string;
  /** Full-length stream resolved through Piped; absent until the first play. */
  streamUrl?: string;
  youtubeId?: string;
  genre?: string;
  year?: string;
  releaseDate?: string;
  explicit?: boolean;
  artistId?: string;
  albumId?: string;
  local?: boolean;
}

export type RepeatMode = "off" | "all" | "one";

export type ThemeMode = "dark" | "light" | "system";

export type Quality = "high" | "balanced" | "saver";

export type PlaylistRule =
  | { type: "likedThisMonth" }
  | { type: "mostPlayed"; period: "30d" | "all" }
  | { type: "recentlyPlayed" }
  | { type: "byArtist"; artist: string }
  | { type: "byGenre"; genre: string }
  | { type: "forgottenFavorites" };

export interface Playlist {
  id: string;
  name: string;
  description: string;
  tracks: Track[];
  createdAt: number;
  cover?: string;
  /** When set, this playlist rebuilds itself from this rule. */
  rule?: PlaylistRule;
  /** Collaborative playlist fields. */
  shared?: boolean;
  sharedCode?: string;
  ownerId?: string;
  ownerName?: string;
  collaborators?: { userId: string; name: string }[];
  /** Tracks added while offline, pending sync. */
  pendingTracks?: Track[];
}

export interface Settings {
  theme: ThemeMode;
  /** Named app theme (see src/lib/themes.ts). */
  skin: string;
  qualityWifi: Quality;
  qualityMobile: Quality;
  crossfade: number;
  gapless: boolean;
  /** Warm the next track: "wifi" (default), "always" or "off". */
  prefetch: "wifi" | "always" | "off";
  speed: number;
  volume: number;
  muted: boolean;
  repeat: RepeatMode;
  shuffle: boolean;
  eqEnabled: boolean;
  eqGains: number[];
  eqPreset: string;
  skipSilence: boolean;
  animatedCanvas: boolean;
  dynamicTheme: boolean;
  visualizer: boolean;
  sleepTimer: number | null;
  sleepMode: "minutes" | "track";
  navGlass: number;
  /** Add similar songs when the queue runs out. */
  autoPlay: boolean;
  /** Auto-save played tracks for offline playback. */
  autoCache: boolean;
  /** Auto-cache on mobile data (off by default). */
  autoCacheOnMobileData: boolean;
  /** Storage limit for downloads in MB; null = unlimited. */
  storageLimitMB: number | null;
  /** Loudness normalization via a dynamics compressor. */
  normalize: boolean;
  /** Force reduced motion (static visualizer, no marquee). */
  reduceMotion: boolean;
}

export interface AlbumRef {
  id: string;
  name: string;
  artist: string;
  artwork: string;
}

export interface ArtistRef {
  id: string;
  name: string;
  artwork: string;
}

export interface LyricLine {
  time: number;
  text: string;
  words: { text: string; time: number }[];
}

/** A country's music identity: what to search, how it sounds, who is nearby. */
export interface RegionProfile {
  code: string;
  name: string;
  flag: string;
  region: string;
  languages: string[];
  /** Search terms that surface the country's own scenes. */
  scenes: string[];
  /** Normalised genre families, used for cross-border cohesion matching. */
  genres: string[];
  moods: string[];
  tempo: "slow" | "mid" | "upbeat";
  /** Countries that blend naturally with this one. */
  neighbors: string[];
}

export type BlendPresetId = "local-heavy" | "balanced" | "discovery";

/** Every knob the cross-border mix builder reads. */
export interface CrossBorderMixConfig {
  preset: BlendPresetId;
  /** 0–1 shares; the three always sum to 1. */
  localShare: number;
  crossBorderShare: number;
  discoveryShare: number;
  /** ISO codes blended in beside the home country. */
  partnerCountries: string[];
  matchGenre: boolean;
  matchMood: boolean;
  matchTempo: boolean;
  size: number;
}

/** One slot of a generated cross-border queue. */
export interface BlendedQueueItem {
  track: Track;
  origin: TrackOrigin;
  group: TrackOrigin["kind"];
  /** Zero-based position in the finished queue. */
  slot: number;
  /** Share of the mix this group was allotted, 0–1. */
  weight: number;
  /** 0–1 scene/era/tempo closeness to the home country (cross-border only). */
  cohesion: number;
}

export interface ViewState {
  type:
    | "home"
    | "search"
    | "explore"
    | "library"
    | "liked"
    | "playlist"
    | "album"
    | "artist"
    | "downloads"
    | "stats"
    | "settings"
    | "notifications"
    | "about"
    | "spotify"
    | "youtube"
    | "room"
    | "stream-health"
    | "duplicates";
  id?: string;
  query?: string;
  title?: string;
}
