import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { engine, type EngineSnapshot } from "../audio/engine";
import type { Playlist, PlaylistRule, Quality, RepeatMode, Settings, Track, ViewState } from "../types";
import { buildSmartPlaylistTracks } from "../lib/smartPlaylists";
import { appThemeFor } from "../lib/themes";
import { extractPalette, shuffleArray, uid } from "../lib/utils";
import { getUserId, getGuestName, setGuestName } from "../lib/userId";
import { logEvent } from "../lib/appLog";
import {
  getXP,
  awardListeningXP,
  awardLikeXP,
  awardPlaylistCreateXP,
  awardPlaylistAddXP,
  awardSignInXP,
} from "../lib/levels";
import { deleteDownload, listDownloads } from "../lib/db";
import { DownloadManager, type DownloadQueueItem } from "../lib/downloadManager";
import { useNetwork, type NetworkState } from "../lib/network";
import { lookupTrack, lookupTracks, searchTracks, setArtworkSize } from "../lib/api";
import { artistKey as canonArtistKey, splitArtists } from "../lib/artists";
import { fetchLyrics } from "../lib/lyrics";
import { setScrobbleConfig, nowPlaying as scrobbleNowPlaying, scrobble as scrobbleTrack } from "../lib/scrobble";
import { youTubeConfigured, searchYouTube } from "../lib/youtube";
import { PlaybackFailure, clearInstanceHealth, clearStreamCache, getCustomPipedInstance, getLastResolveDiagnostic, recordPlaybackError, refreshSourceHealth, resolveTrackStream, subscribeResolveStatus, type FailureCategory, type FailureReason } from "../lib/streams";
import {
  bgStart,
  bgStop,
  bgUpdate,
  bgCheckNotificationsPermission,
  bgRequestNotificationsPermission,
  bgOpenNotificationSettings,
  bgIsNative,
  bgAddControlListener,
  bgAddFocusListener,
  type BgPermission,
} from "../lib/backgroundAudio";
import { supabase, genRoomCode, channelName } from "../lib/room";
import { subscribePlaylist, broadcastPlaylist, isCollabConfigured } from "../lib/collab";
import type { RoomMember, RoomPlayback } from "../lib/room";
import {
  adoptSyncCode,
  cloudConfigured,
  getLibrary,
  getSyncCode,
  putLibrary,
  deviceLabel,
  readLastSync,
  writeLastSync,
  type LibrarySnapshot,
} from "../lib/cloud";
import {
  authConfigured,
  completeSignIn,
  ensureAccessToken,
  readSession,
  signInWithGoogle as startGoogleSignIn,
  signOut as signOutSession,
  type AuthUser,
} from "../lib/auth";

const STORAGE_KEY = "chaosbit:state:v1";

let playbackSnapshot: EngineSnapshot = engine.getSnapshot();
const playbackListeners = new Set<() => void>();
export function subscribePlayback(cb: () => void) {
  playbackListeners.add(cb);
  return () => playbackListeners.delete(cb);
}
export function getPlaybackSnapshot(): EngineSnapshot {
  return playbackSnapshot;
}
export function setPlaybackSnapshot(s: EngineSnapshot) {
  playbackSnapshot = s;
  playbackListeners.forEach((l) => l());
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "dark",
  skin: "compact",
  qualityWifi: "high",
  qualityMobile: "balanced",
  crossfade: 0,
  gapless: true,
  prefetch: "wifi",
  speed: 1,
  volume: 0.8,
  muted: false,
  repeat: "off",
  shuffle: false,
  eqEnabled: false,
  eqGains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  eqPreset: "Flat",
  skipSilence: false,
  animatedCanvas: true,
  dynamicTheme: true,
  visualizer: true,
  sleepTimer: null,
  sleepMode: "minutes",
  navGlass: 62,
  autoPlay: true,
  autoCache: true,
  autoCacheOnMobileData: false,
  storageLimitMB: 1024,
  normalize: false,
  reduceMotion: false,
};

export interface PlayEvent {
  id: string;
  at: number;
  title: string;
  artist: string;
  duration: number;
}

interface Persisted {
  liked: Track[];
  playlists: Playlist[];
  history: Track[];
  playCounts: Record<string, number>;
  artistPlays: Record<string, number>;
  listenedSeconds: number;
  settings: Settings;
  follows: string[];
  playLog: PlayEvent[];
}

const FOLLOWS_KEY = "chaosbit:followed-artists";
const SLEEP_KEY = "chaosbit:sleep:v1";
const OFFSET_KEY = "chaosbit:lyrics-offset:v1";
const PLAY_LOG_LIMIT = 600;

function readFollows(): string[] {
  try {
    const raw = localStorage.getItem(FOLLOWS_KEY);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list)
      ? Array.from(new Set(list.filter((x): x is string => typeof x === "string").map(canonArtistKey).filter(Boolean)))
      : [];
  } catch {
    return [];
  }
}

function readSleep(): { endsAt: number | null; afterTrack: boolean } {
  try {
    const raw = localStorage.getItem(SLEEP_KEY);
    if (!raw) return { endsAt: null, afterTrack: false };
    const parsed = JSON.parse(raw) as { endsAt?: number | null; afterTrack?: boolean };
    const endsAt = typeof parsed.endsAt === "number" && parsed.endsAt > Date.now() ? parsed.endsAt : null;
    return { endsAt, afterTrack: Boolean(parsed.afterTrack) };
  } catch {
    return { endsAt: null, afterTrack: false };
  }
}

function readOffsets(): Record<string, number> {
  try {
    const raw = localStorage.getItem(OFFSET_KEY);
    const parsed = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function readPersisted(): Persisted {
  const fallback: Persisted = {
    liked: [],
    playlists: [],
    history: [],
    playCounts: {},
    artistPlays: {},
    listenedSeconds: 0,
    settings: DEFAULT_SETTINGS,
    follows: [],
    playLog: [],
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<Persisted>) : {};
    return {
      liked: parsed.liked ?? [],
      playlists: parsed.playlists ?? [],
      history: parsed.history ?? [],
      playCounts: parsed.playCounts ?? {},
      artistPlays: parsed.artistPlays ?? {},
      listenedSeconds: parsed.listenedSeconds ?? 0,
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
      follows: Array.from(
        new Set((Array.isArray(parsed.follows) ? parsed.follows : readFollows()).map(canonArtistKey).filter(Boolean)),
      ),
      playLog: Array.isArray(parsed.playLog) ? parsed.playLog : [],
    };
  } catch {
    return fallback;
  }
}


interface SessionState { queue: Track[]; index: number; positionSeconds: number; savedAt: number; }

function readSessionState(): SessionState | null {
  try {
    const raw = localStorage.getItem("chaosbit:session:v1");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as any;
    if (!parsed || !Array.isArray(parsed.queue)) return null;
    const queue = parsed.queue
      .slice(0, 200)
      .map((t: any) => {
        if (!t || typeof t.id !== "string" || !t.id) return null;
        return {
          id: String(t.id),
          title: String(t.title ?? ""),
          artist: String(t.artist ?? ""),
          album: String(t.album ?? ""),
          artwork: String(t.artwork ?? ""),
          duration: Number.isFinite(t.duration) ? Number(t.duration) : 0,
          src: "",
          youtubeId: typeof t.youtubeId === "string" ? t.youtubeId : undefined,
          genre: typeof t.genre === "string" ? t.genre : undefined,
        } as Track;
      })
      .filter((t: Track | null): t is Track => t !== null);
    if (!queue.length) return null;
    const index = Math.min(Math.max(0, Number(parsed.index) || 0), queue.length - 1);
    const positionSeconds = Number.isFinite(parsed.positionSeconds)
      ? Number(parsed.positionSeconds)
      : Number.isFinite(parsed.time)
        ? Number(parsed.time)
        : 0;
    const savedAt = Number.isFinite(parsed.savedAt) ? Number(parsed.savedAt) : Date.now();
    return { queue, index, positionSeconds, savedAt };
  } catch {
    return null;
  }
}

const DISMISSED_SESSION_KEY = "chaosbit:session:dismissed:v1";

function readDismissedSession(): number {
  try {
    const raw = Number(localStorage.getItem(DISMISSED_SESSION_KEY));
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  } catch {
    return 0;
  }
}

function writeDismissedSession(at: number): void {
  try { localStorage.setItem(DISMISSED_SESSION_KEY, String(at)); } catch { /* ignore */ }
}

const restored = readPersisted();

export interface Toast {
  id: string;
  message: string;
}

export interface DownloadEntry {
  url: string;
  track: Track;
  source: "manual" | "auto";
  savedAt: number;
  size: number;
  /** Cached cover object URL, if artwork was cached. */
  artworkUrl?: string;
}

export interface CloudState {
  configured: boolean;
  syncCode: string;
  lastSync: number | null;
  busy: boolean;
  error: string | null;
}

interface AppContextValue {
  liked: Track[];
  likedIds: Set<string>;
  playlists: Playlist[];
  history: Track[];
  playCounts: Record<string, number>;
  artistPlays: Record<string, number>;
  listenedSeconds: number;
  downloads: Record<string, DownloadEntry>;
  downloadQueue: DownloadQueueItem[];
  pauseDownload: (id: string) => void;
  resumeDownload: (id: string) => void;
  cancelDownload: (id: string) => void;
  retryDownload: (id: string) => void;
  localTracks: Track[];
  settings: Settings;
  palette: { accent: string; secondary: string };
  network: NetworkState;
  audioTier: Quality;
  queue: Track[];
  index: number;
  currentTrack: Track | null;
  contextLabel: string;
  view: ViewState;
  navDepth: number;
  queueOpen: boolean;
  nowPlayingOpen: boolean;
  eqOpen: boolean;
  sleepEndsAt: number | null;
  sleepMode: "minutes" | "track";
  toasts: Toast[];
  /** Android notification permission state for background playback. */
  bgPermission: BgPermission;
  /** True while the first-play permission dialog is open. */
  bgAskOpen: boolean;
  /** Ask Android for the notification permission; true when allowed. */
  requestBackgroundPermission: () => Promise<boolean>;
  /** Close the dialog without allowing, and do not ask again. */
  dismissBackgroundPermission: () => void;
  /** Open the app's Android notification settings. */
  openBackgroundSettings: () => Promise<void>;
  navigate: (view: ViewState) => void;
  goBack: () => void;
  setQueueOpen: (open: boolean) => void;
  setNowPlayingOpen: (open: boolean) => void;
  setEqOpen: (open: boolean) => void;
  toast: (message: string) => void;
  playTracks: (tracks: Track[], startIndex?: number, label?: string) => void;
  importSharedQueue: (ids: string[], mode: "replace" | "add") => Promise<{ imported: number; skipped: number }>;
  /** Resolving / playing / failed state for the current song. */
  playback: PlaybackStatus;
  /** Try the current song again after a failed stream resolve. */
  retryPlayback: () => void;
  playTrackNow: (track: Track) => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  seek: (seconds: number) => void;
  nudge: (delta: number) => void;
  addToQueue: (track: Track) => void;
  playNext: (track: Track) => void;
  removeFromQueue: (index: number) => void;
  clearQueue: () => void;
  /** Keep the current track, drop everything after it. */
  clearUpcoming: () => void;
  /** Pull similar songs when the queue runs dry. */
  autoExtend: () => Promise<boolean>;
  /** Start an endless Track Radio from one seed song. */
  startRadio: (track: Track) => Promise<void>;
  /** Stop Track Radio; the queue stays as it is. */
  stopRadio: () => void;
  /** The seed track of the active radio, or null when radio is off. */
  radioSeed: Track | null;
  follows: string[];
  toggleFollow: (artistKey: string) => void;
  isFollowing: (artistKey: string) => boolean;
  playLog: PlayEvent[];
  lyricsOffsetFor: (trackId: string) => number;
  setLyricsOffset: (trackId: string, seconds: number) => void;
  /** Drag-and-drop reorder that keeps playback on the same track. */
  reorderQueue: (from: number, to: number) => void;
  moveInQueue: (index: number, direction: -1 | 1) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  toggleLike: (track: Track) => void;
  isLiked: (track: Track) => boolean;
  removeLikedTrack: (trackId: string) => void;
  removeLocalTrack: (trackId: string) => void;
  updateTrackMetadata: (trackId: string, patch: Partial<Track>) => void;
  createPlaylist: (name: string, tracks?: Track[], rule?: PlaylistRule) => Playlist;
  deletePlaylist: (id: string) => void;
  renamePlaylist: (id: string, name: string) => void;
  addTrackToPlaylist: (playlistId: string, track: Track) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  freezePlaylist: (playlistId: string) => void;
  makePlaylistCollaborative: (id: string) => void;
  stopSharingPlaylist: (id: string) => void;
  joinSharedPlaylist: (code: string) => Promise<boolean>;
  addTrackToSharedPlaylist: (playlistId: string, track: Track) => void;
  removeTrackFromSharedPlaylist: (playlistId: string, trackId: string) => void;
  downloadTrack: (track: Track) => Promise<void>;
  removeDownload: (trackId: string) => Promise<void>;
  importFiles: (files: FileList | File[]) => void;
  setSleepTimer: (minutes: number | null, mode?: "minutes" | "track") => void;
  clearHistory: () => void;
  cloud: CloudState;
  backupToCloud: () => Promise<void>;
  restoreFromCloud: () => Promise<void>;
  /** Write the library to a local JSON file and share it. */
  exportLibraryFile: () => Promise<void>;
  /** Replace the whole library with a validated snapshot. */
  replaceLibrary: (data: LibrarySnapshot) => void;
  /** Merge a snapshot into the current library. */
  mergeLibrary: (data: LibrarySnapshot, restoreSettings: boolean) => void;
  linkSyncCode: (code: string) => boolean;
  syncNow: () => Promise<void>;
  remoteSession: SessionState | null;
  resumeRemoteSession: () => Promise<void>;
  dismissRemoteSession: () => void;
  authConfigured: boolean;
  account: AuthUser | null;
  userId: string;
  displayName: string;
  setDisplayName: (name: string) => boolean;
  xp: number;
  signInWithGoogle: () => Promise<void>;
  signOutAccount: () => Promise<void>;
  /** Sign out, then reopen the Google account chooser. */
  switchGoogleAccount: () => Promise<void>;
  room: { mode: "none" | "hosting" | "joined"; code: string; hostName: string; hostUserId: string; members: RoomMember[]; hostPlayback: RoomPlayback | null; outOfSync: boolean; queue: Track[]; votes: Record<string, string[]> };
  createRoom: () => void;
  joinRoom: (code: string) => void;
  leaveRoom: () => void;
  resyncRoom: () => void;
  addToRoomQueue: (track: Track) => void;
  voteRoomTrack: (trackId: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function nextIndexFor(queue: Track[], index: number, repeat: RepeatMode): number {
  if (!queue.length) return -1;
  if (index + 1 < queue.length) return index + 1;
  return repeat === "all" ? 0 : -1;
}

/**
 * Candidate tracks for Track Radio, built only from the seed and the listener's
 * own liked/history data. Returns catalog tracks; never repeats within itself.
 */
async function buildRadioCandidates(
  seed: Track,
  liked: Track[],
  history: Track[],
  hasTaste: boolean
): Promise<Track[]> {
  const out: Track[] = [];
  const push = (t: Track) => {
    if (!t || !t.id || out.some((x) => x.id === t.id)) return;
    out.push(t);
  };

  // Same artist first.
  try {
    if (seed.artistId) {
      const ts = await lookupTracks(seed.artistId, 25);
      ts.forEach(push);
    }
    if (out.length < 5) {
      const ts = await searchTracks(seed.artist, 25);
      ts.forEach(push);
    }
  } catch {
    /* ignore */
  }

  if (hasTaste) {
    // Other artists the listener has liked or played.
    const artists: Track[] = [];
    const seenArtists = new Set<string>([seed.artist.toLowerCase()]);
    for (const t of [...history.slice(0, 12), ...liked]) {
      const key = t.artist.toLowerCase();
      if (!key || seenArtists.has(key)) continue;
      seenArtists.add(key);
      artists.push(t);
      if (artists.length >= 4) break;
    }
    for (const t of artists) {
      try {
        let ts: Track[] = [];
        if (t.artistId) ts = await lookupTracks(t.artistId, 12).catch(() => [] as Track[]);
        if (ts.length < 3) {
          const more = await searchTracks(t.artist, 12).catch(() => [] as Track[]);
          ts = [...ts, ...more];
        }
        ts.forEach(push);
      } catch {
        /* skip */
      }
    }

    // Same genre when the data has one.
    if (seed.genre) {
      try {
        const ts = await searchTracks(seed.genre, 25).catch(() => [] as Track[]);
        ts.forEach(push);
      } catch {
        /* ignore */
      }
    }

    // Listener's own liked tracks that match the seed's artist or genre.
    for (const t of liked) {
      const sameArtist = t.artist.toLowerCase() === seed.artist.toLowerCase();
      const sameGenre = !!seed.genre && t.genre === seed.genre;
      if (sameArtist || sameGenre) push(t);
    }
  }

  // Never include the seed itself as a "related" pick; it is added separately.
  return out.filter((t) => t.id !== seed.id);
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}

/** What the player is doing between a tap and audible audio. */
export interface PlaybackStatus {
  state: "idle" | "loading" | "playing" | "error";
  message: string | null;
  trackId: string | null;
  /** Structured failure reason; set when state is "error". */
  reason?: FailureReason | null;
  /** Source-layer category for the failure. */
  category?: FailureCategory | null;
  serversTried?: number;
  serversBlocked?: number;
}

export function usePlayback(): EngineSnapshot {
  return useSyncExternalStore(subscribePlayback, getPlaybackSnapshot, getPlaybackSnapshot);
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [liked, setLiked] = useState<Track[]>(restored.liked);
  const [storedPlaylists, setStoredPlaylists] = useState<Playlist[]>(restored.playlists);
  const storedPlaylistsRef = useRef<Playlist[]>(restored.playlists);
  const [history, setHistory] = useState<Track[]>(restored.history);
  const [playCounts, setPlayCounts] = useState<Record<string, number>>(restored.playCounts);
  const [artistPlays, setArtistPlays] = useState<Record<string, number>>(restored.artistPlays);
  const [listenedSeconds, setListenedSeconds] = useState(restored.listenedSeconds);
  const [settings, setSettings] = useState<Settings>(restored.settings);
  const [downloads, setDownloads] = useState<Record<string, DownloadEntry>>({});
  const [downloadQueue, setDownloadQueue] = useState<DownloadQueueItem[]>([]);
  const downloadManagerRef = useRef<DownloadManager | null>(null);
  const sharedSubsRef = useRef<Map<string, () => void>>(new Map());
  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  const restoredSession = readSessionState();
  const [remoteSession, setRemoteSession] = useState<SessionState | null>(null);
  const [queue, setQueue] = useState<Track[]>(restoredSession?.queue ?? []);
  const [index, setIndex] = useState(restoredSession?.index ?? 0);
  const [radioSeed, setRadioSeed] = useState<Track | null>(null);
  const radioSeedRef = useRef<Track | null>(null);
  const radioPlayedRef = useRef<Set<string>>(new Set());
  const [contextLabel, setContextLabel] = useState("");
  const [navStack, setNavStack] = useState<ViewState[]>([{ type: "home" }]);
  const [queueOpen, setQueueOpen] = useState(false);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [eqOpen, setEqOpen] = useState(false);
  const [bgPermission, setBgPermission] = useState<BgPermission>("unsupported");
  const [bgAskOpen, setBgAskOpen] = useState(false);
  const bgAskedRef = useRef(false);
  const [sleepEndsAt, setSleepEndsAt] = useState<number | null>(() => readSleep().endsAt);
  const [sleepAfterTrack, setSleepAfterTrack] = useState(() => readSleep().afterTrack);
  const [sleepMode, setSleepMode] = useState<"minutes" | "track">("minutes");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [palette, setPalette] = useState({ accent: "#1ed760", secondary: "#2ee6c5" });
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [syncCode, setSyncCode] = useState(getSyncCode);
  const [lastSync, setLastSync] = useState<number | null>(readLastSync);
  const [account, setAccount] = useState<AuthUser | null>(() => readSession()?.user ?? null);
  const [userId] = useState<string>(() => getUserId());
  const [guestName, setGuestNameState] = useState<string>(() => getGuestName());
  const [xp, setXp] = useState<number>(() => getXP());
  const [follows, setFollows] = useState<string[]>(restored.follows);
  const [playLog, setPlayLog] = useState<PlayEvent[]>(restored.playLog);

  const playlistKnownTracks = useMemo(() => {
    const m = new Map<string, Track>();
    for (const t of [...liked, ...history, ...storedPlaylists.flatMap((p) => p.tracks)]) m.set(t.id, t);
    return m;
  }, [liked, history, storedPlaylists]);

  const playlists = useMemo(
    () =>
      storedPlaylists.map((pl) => {
        if (!pl.rule) return pl;
        return {
          ...pl,
          tracks: buildSmartPlaylistTracks(pl.rule, {
            liked,
            history,
            playLog,
            playCounts,
            knownTracks: playlistKnownTracks,
          }),
        };
      }),
    [storedPlaylists, liked, history, playLog, playCounts, playlistKnownTracks]
  );
  const [lyricsOffsets, setLyricsOffsets] = useState<Record<string, number>>(() => readOffsets());
  const [roomMode, setRoomMode] = useState<"none" | "hosting" | "joined">("none");
  const roomVotesRef = useRef<Record<string, string[]>>({});
  const [roomQueue, setRoomQueue] = useState<Track[]>([]);
  const [roomVotes, setRoomVotes] = useState<Record<string, string[]>>({});
  const [roomCode, setRoomCode] = useState("");
  const [roomHostName, setRoomHostName] = useState("");
  const [roomHostUserId, setRoomHostUserId] = useState("");
  const [roomMembers, setRoomMembers] = useState<RoomMember[]>([]);
  const [roomHostPlayback, setRoomHostPlayback] = useState<RoomPlayback | null>(null);
  const [roomOutOfSync, setRoomOutOfSync] = useState(false);
  const roomChannelRef = useRef<any>(null);
  const roomHeartbeatRef = useRef<number>(0);
  const roomIsHostRef = useRef(false);
  const roomHostUserIdRef = useRef("");
  const roomFollowingRef = useRef(false);
  const [playback, setPlayback] = useState<PlaybackStatus>({ state: "idle", message: null, trackId: null, reason: null, category: null });
  const backendRef = useRef<"engine" | "youtube">("engine");
  const suppressToastRef = useRef(false);
  const attemptRef = useRef(0);
  const preResolveGenRef = useRef(0);
  const preResolveTargetRef = useRef<string | null>(null);
  const syncTimerRef = useRef<number | null>(null);
  const dirtyRef = useRef<boolean>(false);
  const applyingRemoteRef = useRef<boolean>(false);
  const readyRef = useRef<boolean>(false);
  const prevSnapshotRef = useRef<string | null>(null);
  const mediaErrorRef = useRef<string | null>(null);
  const streamMetaRef = useRef<{ url: string; mimeType?: string } | null>(null);

  const sleepFadedRef = useRef(false);
  const wasPlayingBeforeFocusRef = useRef(false);
  const duckedRef = useRef(false);
  const prevVolumeRef = useRef(0.8);

  const unshuffled = useRef<Track[] | null>(null);
  const sleepArmedIndex = useRef(-1);
  const trackStartRef = useRef<number>(Date.now());
  const currentPlayAwardedRef = useRef<boolean>(false);
  const currentTrack = queue[index] ?? null;
  const displayName = account?.name ?? guestName;
  const view = navStack[navStack.length - 1];

  const network = useNetwork();

  // Warm the hidden YouTube player during idle time so the first song does
  // not wait for the IFrame API script to load.
  useEffect(() => {
    const id = window.setTimeout(() => engine.warmYouTube(), 1200);
    return () => window.clearTimeout(id);
  }, []);

  const followHostPlayback = useCallback(async (msg: RoomPlayback) => {
    if (roomIsHostRef.current) return;
    const ct = currentTrack;
    if (msg.track && (!ct || ct.id !== msg.track.id)) {
      // resolve stream
      try {
        const { resolveTrackStream } = await import("../lib/streams");
        const t: Track = {
          id: msg.track.id,
          title: msg.track.title,
          artist: msg.track.artist,
          album: msg.track.album ?? "",
          artwork: msg.track.artwork ?? "",
          duration: msg.track.duration ?? 0,
          src: "",
          youtubeId: msg.track.youtubeId,
        };
        const resolved = await resolveTrackStream(t);
        if (!resolved) { toast("Could not load the host's track — staying for the next one"); return; }
        const trackWithSrc = { ...t, src: resolved.url, mimeType: resolved.mimeType } as any;
        playTracks([trackWithSrc], 0, "Room");
      } catch {
        toast("Could not load the host's track — staying for the next one");
      }
    }
    // playing state
    roomFollowingRef.current = true;
    const snap = engine.getSnapshot();
    if (msg.playing && !snap.playing) engine.playCurrent();
    if (!msg.playing && snap.playing) engine.pause();
    // seek if drift > 3s
    const hostPos = msg.positionSeconds + (Date.now() - msg.sentAt) / 1000;
    const curPos = snap.time ?? 0;
    if (Math.abs(hostPos - curPos) > 3) {
      engine.seek(hostPos);
    }
    setTimeout(() => { roomFollowingRef.current = false; }, 0);
  }, [currentTrack]);

  const createRoom = useCallback(() => {
    if (!supabase) { toast("Rooms need Supabase configured"); return; }
    if (!network.online) { toast("Rooms need the internet"); return; }
    const code = genRoomCode();
    roomIsHostRef.current = true;
    const ch = supabase.channel(channelName(code), { config: { presence: { key: getUserId() } } });
    roomChannelRef.current = ch;
    ch.on("presence", { event: "sync" }, () => {
      const state = ch.presenceState();
      const members: RoomMember[] = [];
      Object.keys(state).forEach((k) => {
        const arr = state[k] as any[];
        if (arr && arr.length) {
          const p = arr[0];
          members.push({ userId: p.userId, name: p.name, host: p.userId === getUserId() });
        }
      });
      setRoomMembers(members);
    });
    ch.on("broadcast", { event: "playback" }, () => { /* host ignores own */ });
    ch.on("broadcast", { event: "queue" }, (payload: any) => {
      const msg = payload?.payload;
      if (!msg) return;
      if (Array.isArray(msg.tracks)) setRoomQueue(msg.tracks);
      if (msg.votes) setRoomVotes(msg.votes);
    });
    ch.on("broadcast", { event: "queue_add" }, (payload: any) => {
      const t = payload?.payload?.track;
      if (!t) return;
      setRoomQueue((q) => (q.some((x) => x.id === t.id) ? q : [...q, t]));
    });
    ch.on("broadcast", { event: "vote" }, (payload: any) => {
      const { trackId, userId, on } = payload?.payload ?? {};
      if (!trackId || !userId) return;
      setRoomVotes((prev) => {
        const cur = prev[trackId] ?? [];
        const next = on ? (cur.includes(userId) ? cur : [...cur, userId]) : cur.filter((u) => u !== userId);
        return { ...prev, [trackId]: next };
      });
    });
    ch.subscribe(async (status: string) => {
      if (status === "SUBSCRIBED") {
        await ch.track({ userId: getUserId(), name: getGuestName(), host: true });
        roomHostUserIdRef.current = getUserId();
        setRoomMode("hosting");
        setRoomCode(code);
        setRoomHostName(getGuestName());
        setRoomHostUserId(getUserId());
        toast(`Room ${code} created`);
      }
    });
    // heartbeat
    roomHeartbeatRef.current = window.setInterval(() => {
      if (!roomIsHostRef.current) return;
      const ct = currentTrack;
      const snap = engine.getSnapshot();
      const msg: RoomPlayback = {
        track: ct ? { id: ct.id, title: ct.title, artist: ct.artist, album: ct.album, artwork: ct.artwork, duration: ct.duration, youtubeId: ct.youtubeId } : null,
        positionSeconds: snap.time ?? 0,
        playing: !!snap.playing,
        sentAt: Date.now(),
      };
      ch.send({ type: "broadcast", event: "playback", payload: msg });
    }, 5000);
  }, [network.online, currentTrack]);

  const joinRoom = useCallback((code: string) => {
    if (!supabase) { toast("Rooms need Supabase configured"); return; }
    if (!network.online) { toast("Rooms need the internet"); return; }
    const c = (code || "").toUpperCase().trim();
    if (c.length !== 6) { toast("Enter a 6-letter code"); return; }
    roomIsHostRef.current = false;
    const ch = supabase.channel(channelName(c), { config: { presence: { key: getUserId() } } });
    roomChannelRef.current = ch;
    ch.on("presence", { event: "sync" }, () => {
      const state = ch.presenceState();
      const members: RoomMember[] = [];
      let hostName = "";
      let hostId = "";
      Object.keys(state).forEach((k) => {
        const arr = state[k] as any[];
        if (arr && arr.length) {
          const p = arr[0];
          const isHost = !!p.host;
          members.push({ userId: p.userId, name: p.name, host: isHost });
          if (isHost) { hostName = p.name; hostId = p.userId; }
        }
      });
      setRoomMembers(members);
      if (hostName) { setRoomHostName(hostName); setRoomHostUserId(hostId); roomHostUserIdRef.current = hostId; }
    });
    ch.on("broadcast", { event: "playback" }, (payload: any) => {
      const msg = payload?.payload as RoomPlayback;
      if (!msg) return;
      setRoomHostPlayback(msg);
      // follow logic
      followHostPlayback(msg);
    });
    ch.on("broadcast", { event: "queue" }, (payload: any) => {
      const msg = payload?.payload;
      if (!msg) return;
      if (Array.isArray(msg.tracks)) setRoomQueue(msg.tracks);
      if (msg.votes) setRoomVotes(msg.votes);
    });
    ch.on("broadcast", { event: "queue_add" }, (payload: any) => {
      const t = payload?.payload?.track;
      if (!t) return;
      setRoomQueue((q) => (q.some((x) => x.id === t.id) ? q : [...q, t]));
    });
    ch.on("broadcast", { event: "vote" }, (payload: any) => {
      const { trackId, userId, on } = payload?.payload ?? {};
      if (!trackId || !userId) return;
      setRoomVotes((prev) => {
        const cur = prev[trackId] ?? [];
        const next = on ? (cur.includes(userId) ? cur : [...cur, userId]) : cur.filter((u) => u !== userId);
        return { ...prev, [trackId]: next };
      });
    });
    ch.on("presence", { event: "leave" }, (payload: any) => {
      const left = payload?.key;
      if (left && left === roomHostUserIdRef.current) {
        toast("Host left the room");
        leaveRoom();
      }
    });
    ch.subscribe(async (status: string) => {
      if (status === "SUBSCRIBED") {
        await ch.track({ userId: getUserId(), name: getGuestName(), host: false });
        setRoomMode("joined");
        setRoomCode(c);
        toast(`Joined room ${c}`);
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        toast("No room with that code — check the code and try again");
        leaveRoom();
      }
    });
  }, [network.online]);

  const resyncRoom = useCallback(() => {
    if (roomHostPlayback) {
      roomFollowingRef.current = true;
      void followHostPlayback(roomHostPlayback);
      setRoomOutOfSync(false);
      setTimeout(() => { roomFollowingRef.current = false; }, 0);
    }
  }, [roomHostPlayback, followHostPlayback]);

  const leaveRoom = useCallback(() => {
    if (roomChannelRef.current) {
      try { roomChannelRef.current.unsubscribe(); } catch { /* ignore */ }
      roomChannelRef.current = null;
    }
    if (roomHeartbeatRef.current) { window.clearInterval(roomHeartbeatRef.current); roomHeartbeatRef.current = 0; }
    roomIsHostRef.current = false;
    setRoomMode("none");
    setRoomCode("");
    setRoomHostName("");
    setRoomHostUserId("");
    setRoomMembers([]);
    setRoomHostPlayback(null);
    setRoomOutOfSync(false);
    setRoomQueue([]);
    setRoomVotes({});
  }, []);

  const addToRoomQueue = useCallback((track: Track) => {
    if (!roomChannelRef.current) { return; }
    const payloadTrack = { id: track.id, title: track.title, artist: track.artist, album: track.album, artwork: track.artwork, duration: track.duration, youtubeId: track.youtubeId };
    if (roomIsHostRef.current) {
      setQueue((q) => (q.some((t) => t.id === track.id) ? q : [...q, track]));
    }
    roomChannelRef.current.send({ type: "broadcast", event: "queue_add", payload: { track: payloadTrack } });
    setRoomQueue((q) => (q.some((t) => t.id === track.id) ? q : [...q, track]));
  }, []);

  const voteRoomTrack = useCallback((trackId: string) => {
    if (!roomChannelRef.current) return;
    const userId = getUserId();
    setRoomVotes((prev) => {
      const cur = prev[trackId] ?? [];
      const on = !cur.includes(userId);
      const next = on ? (cur.includes(userId) ? cur : [...cur, userId]) : cur.filter((u) => u !== userId);
      roomChannelRef.current?.send({ type: "broadcast", event: "vote", payload: { trackId, userId, on } });
      return { ...prev, [trackId]: next };
    });
  }, []);

  useEffect(() => { roomVotesRef.current = roomVotes; }, [roomVotes]);
  useEffect(() => {
    if (roomMode !== "hosting") return;
    setRoomQueue(queue);
  }, [roomMode, queue]);
  useEffect(() => {
    if (roomMode !== "hosting" || !roomChannelRef.current) return;
    roomChannelRef.current.send({ type: "broadcast", event: "queue", payload: { tracks: roomQueue, votes: roomVotes } });
  }, [roomMode, roomQueue, roomVotes]);

  const stateRef = useRef({ queue, index, settings, downloads, network, liked });
  stateRef.current = { queue, index, settings, downloads, network, liked };
  // Per-network quality: Wi-Fi/Ethernet use their own ceiling, mobile data its own.
  const audioTier: Quality =
    network.kind === "cellular"
      ? settings.qualityMobile
      : network.kind === "wifi" || network.kind === "ethernet"
        ? settings.qualityWifi
        : settings.qualityWifi;

  const tierRef = useRef<Quality>(audioTier);
  tierRef.current = audioTier;

  const toast = useCallback((message: string) => {
    const id = uid("toast");
    setToasts((t) => [...t.slice(-2), { id, message }]);
    window.setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200);
  }, []);

  // Honest loading text: the resolver says when servers are slow.
  useEffect(
    () =>
      subscribeResolveStatus((status) => {
        if (!/still trying/i.test(status.text)) return;
        setPlayback((p) => (p.state === "loading" ? { ...p, message: status.text } : p));
      }),
    []
  );

  useEffect(() => {
    if (!account) return;
    const res = awardSignInXP();
    if (res.awarded > 0 && res.level) {
      setXp(res.level.total);
      if (res.level.leveledUp) toast(`Level Up! You are now Level ${res.level.newLevel} — ${res.level.title}`);
    }
  }, [account, toast]);

  // Finish a Google sign-in redirect (?code=…) exactly once per page load.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const outcome = await completeSignIn().catch((err: unknown) => ({
        error: err instanceof Error ? err.message : "Sign-in failed",
      }));
      if (!outcome || cancelled) return;
      if ("error" in outcome) {
        toast(outcome.error);
        return;
      }
      setAccount(outcome.user);
      setLastSync(null);
      logEvent("General", `Signed in as ${outcome.user.email}`);
      toast(`Signed in as ${outcome.user.email}`);
    })();
    return () => {
      cancelled = true;
    };
  }, [toast]);

  // Native (Capacitor) Google sign-in completes via a deep-link callback.
  useEffect(() => {
    let cancelled = false;
    let removeListener: (() => void) | undefined;
    void (async () => {
      let Capacitor: any;
      let App: any;
      try {
        Capacitor = (await import("@capacitor/core")).Capacitor;
        if (!Capacitor.isNativePlatform()) return;
        App = (await import("@capacitor/app")).App;
      } catch {
        return;
      }
      const finish = async (url: string) => {
        if (cancelled) return;
        const outcome = await completeSignIn(url).catch((err: unknown) => ({
          error: err instanceof Error ? err.message : "Sign-in failed",
        }));
        if (cancelled || !outcome) return;
        if ("error" in outcome) {
          toast(outcome.error);
          return;
        }
        setAccount(outcome.user);
        setLastSync(null);
        toast(`Signed in as ${outcome.user.email}`);
      };
      try {
        const launch = await App.getLaunchUrl();
        if (launch?.url) await finish(launch.url);
      } catch {
        // ignore
      }
      const handle = await App.addListener("appUrlOpen", (ev: { url: string }) => {
        void finish(ev.url);
      });
      removeListener = () => handle.remove();
    })();
    return () => {
      cancelled = true;
      removeListener?.();
    };
  }, [toast]);

  const recordPlay = useCallback((track: Track | undefined) => {
    if (!track) return;
    setPlayCounts((p) => ({ ...p, [track.id]: (p[track.id] ?? 0) + 1 }));
    setArtistPlays((p) => {
      // Count each artist of a song on their own page.
      const next = { ...p };
      for (const name of splitArtists(track.artist)) next[name] = (next[name] ?? 0) + 1;
      return next;
    });
    setHistory((h) => [track, ...h.filter((t) => t.id !== track.id)].slice(0, 60));
    setPlayLog((log) =>
      [{ id: track.id, at: Date.now(), title: track.title, artist: track.artist, duration: track.duration || 0 }, ...log].slice(
        0,
        PLAY_LOG_LIMIT
      )
    );
  }, []);

  const withOffline = useCallback((track: Track): Track => {
    const dl = stateRef.current.downloads[track.id];
    if (!dl) return track;
    return { ...track, src: dl.url, artwork: dl.artworkUrl ?? track.artwork };
  }, []);

  const persistSession = useCallback(() => {
    try {
      const { queue: q, index: i } = stateRef.current;
      if (!q || !q.length) {
        localStorage.removeItem("chaosbit:session:v1");
        return;
      }
      const stable = q.slice(0, 200).map((t) => ({
        id: t.id,
        title: t.title,
        artist: t.artist,
        album: t.album,
        artwork: t.artwork,
        duration: t.duration,
        youtubeId: t.youtubeId,
        genre: t.genre,
      }));
      const idx = Math.min(Math.max(0, i), stable.length - 1);
      const pos = engine.getSnapshot().time || 0;
      localStorage.setItem(
        "chaosbit:session:v1",
        JSON.stringify({ queue: stable, index: idx, positionSeconds: pos, savedAt: Date.now() })
      );
    } catch {
      /* ignore */
    }
  }, []);

  const armFrom = useCallback(
    (q: Track[], i: number, repeat: RepeatMode) => {
      if (repeat === "one") {
        engine.armNext(null);
        return;
      }
      // Data-saver profile: don't spend bandwidth preloading the next track,
      // crossfade and seamless gapless give way to plain sequential playback.
      if (tierRef.current === "saver") {
        engine.armNext(null);
        return;
      }
      const nxt = i + 1 < q.length ? q[i + 1] : repeat === "all" && q.length ? q[0] : null;
      // Only preload a track that already has a full-length source; a catalogue
      // preview must never slip into gapless playback.
      const ready = nxt && (nxt.streamUrl || stateRef.current.downloads[nxt.id]);
      engine.armNext(ready && nxt ? withOffline(nxt) : null);
    },
    [withOffline]
  );

  /**
   * Pre-resolve the immediate next track in the background so gapless playback
   * starts instantly. Only one resolve at a time, only for the next track.
   */
  const preResolveNext = useCallback(() => {
    const prefetch = stateRef.current.settings.prefetch ?? "wifi";
    if (!stateRef.current.settings.gapless) return;
    if (prefetch === "off") return;
    if (prefetch === "wifi" && stateRef.current.network.kind === "cellular") return;
    if (tierRef.current === "saver") return;
    const { queue: q, index: i, settings } = stateRef.current;
    if (!q.length) return;
    const repeat = settings.repeat;
    if (repeat === "one") return;
    const nxt = i + 1 < q.length ? q[i + 1] : repeat === "all" && q.length ? q[0] : null;
    if (!nxt) return;
    // Downloads / already-resolved tracks: just arm via the existing path.
    if (stateRef.current.downloads[nxt.id] || nxt.streamUrl) {
      armFrom(q, i, repeat);
      return;
    }
    // Avoid duplicate in-flight resolves for the same target.
    if (preResolveTargetRef.current === nxt.id) return;
    preResolveTargetRef.current = nxt.id;
    const gen = ++preResolveGenRef.current;
    const targetId = nxt.id;
    // Fetch the next YouTube id early. Then the next song starts the embed
    // without a search delay.
    if (youTubeConfigured() && !nxt.youtubeId) {
      void searchYouTube(`${nxt.title} ${nxt.artist}`, 1)
        .then((res) => {
          const id = res[0]?.id;
          if (!id) return;
          const { queue: q2, index: i2, settings: s2 } = stateRef.current;
          const stillNext =
            i2 + 1 < q2.length ? q2[i2 + 1] : s2.repeat === "all" && q2.length ? q2[0] : null;
          if (!stillNext || stillNext.id !== targetId) return;
          setQueue((qq) => qq.map((t) => (t.id === targetId ? { ...t, youtubeId: id } : t)));
        })
        .catch(() => undefined);
    }
    void resolveTrackStream(nxt, false, tierRef.current)
      .then((stream) => {
        if (gen !== preResolveGenRef.current) return;
        // Stale-guard: ensure this track is still the immediate next track.
        const { queue: q2, index: i2, settings: s2 } = stateRef.current;
        const repeat2 = s2.repeat;
        const stillNext =
          i2 + 1 < q2.length ? q2[i2 + 1] : repeat2 === "all" && q2.length ? q2[0] : null;
        if (!stillNext || stillNext.id !== targetId) return;
        // Never arm the currently playing track.
        if (stillNext.id === q2[i2]?.id) return;
        const full = { ...nxt, src: stream.url, streamUrl: stream.url, duration: stream.duration || nxt.duration };
        setQueue((qq) => qq.map((t) => (t.id === targetId ? { ...t, src: full.src, streamUrl: full.src, duration: full.duration } : t)));
        if (stateRef.current.settings.gapless && tierRef.current !== "saver") {
          const updated = stateRef.current.queue.find((t) => t.id === targetId) || full;
          engine.armNext(withOffline(updated));
        }
      })
      .catch(() => {
        if (gen !== preResolveGenRef.current) return;
        // Fail silently: log to playback diagnostic only.
        try {
          const diag = getLastResolveDiagnostic();
          if (diag) {
            // diagnostic already recorded by resolver; nothing more to do
          }
        } catch {
          /* ignore */
        }
      })
      .finally(() => {
        if (preResolveTargetRef.current === targetId) preResolveTargetRef.current = null;
      });
  }, [armFrom, withOffline]);

  /**
   * Play a track in full.
   *
   * Order: the downloaded copy if there is one, then a full-length audio
   * stream from Piped, then the official YouTube embed when an API key is
   * configured, then an honest error with Retry. A 30-second catalogue
   * preview is never used as the playback source.
   */
  const playResolved = useCallback(
    async (track: Track, force = false) => {
      const myAttempt = ++attemptRef.current;
      mediaErrorRef.current = null;

      // Imported local files play straight from their blob URL. They are never
      // looked up on YouTube or Piped, and they work without a network.
      if (track.local && /^blob:|^data:/i.test(track.src || "")) {
        engine.prime();
        setPlayback({ state: "loading", message: null, trackId: track.id });
        try {
          backendRef.current = "engine";
          streamMetaRef.current = null;
          suppressToastRef.current = false;
          await engine.play({ ...track, streamUrl: undefined, youtubeId: undefined });
          if (attemptRef.current !== myAttempt) return;
          setPlayback({ state: "playing", message: null, trackId: track.id });
          preResolveNext();
          return;
        } catch (err) {
          if (attemptRef.current !== myAttempt) return;
          const raw = err instanceof Error ? err.message : mediaErrorRef.current || "";
          const message = raw || "This local file could not play — try importing it again";
          engine.pause();
          setPlayback({ state: "error", message, trackId: track.id, reason: "playback-error", category: "bad-data" });
          toast(message);
          return;
        }
      }

      if (typeof navigator !== "undefined" && navigator.onLine === false && !stateRef.current.downloads[track.id]) {
        setPlayback({ state: "error", message: "This song isn’t downloaded — connect to the internet to play it", trackId: track.id, reason: "playback-error", category: "network" });
        return;
      }
      engine.prime();

      const confirmPlaying = async (timeoutMs: number) => {
        const started = Date.now();
        while (Date.now() - started < timeoutMs) {
          if (mediaErrorRef.current) return false;
          const snap = engine.getSnapshot();
          if (snap.playing && !snap.stalled) return true;
          await new Promise((r) => setTimeout(r, 250));
        }
        if (mediaErrorRef.current) return false;
        const snap = engine.getSnapshot();
        return snap.playing && !snap.stalled;
      };

      const cached = stateRef.current.downloads[track.id];
      if (cached?.url) {
        backendRef.current = "engine";
        setPlayback({ state: "playing", message: null, trackId: track.id });
        void engine.play({ ...track, src: cached.url, artwork: cached.artworkUrl ?? track.artwork });
        setQueue((q) => q.map((t) => (t.id === track.id ? { ...t, artwork: cached.artworkUrl ?? t.artwork } : t)));
        preResolveNext();
        return;
      }

      suppressToastRef.current = true;

      // Fast path: YouTube embed. The player is warmed at startup, so a known
      // video id starts at once and does not wait for the slow Piped race.
      const startYouTube = async (videoId: string): Promise<boolean> => {
        backendRef.current = "youtube";
        streamMetaRef.current = null;
        await engine.play({ ...track, youtubeId: videoId });
        return confirmPlaying(6000);
      };

      if (!force && !track.streamUrl) {
        let videoId = track.youtubeId ?? null;
        if (!videoId && youTubeConfigured()) {
          setPlayback({ state: "loading", message: "Starting YouTube…", trackId: track.id });
          try {
            const res = await searchYouTube(`${track.title} ${track.artist}`, 1);
            videoId = res[0]?.id ?? null;
          } catch {
            videoId = null;
          }
        }
        if (videoId) {
          try {
            if (await startYouTube(videoId)) {
              if (attemptRef.current !== myAttempt) return;
              setPlayback({ state: "playing", message: null, trackId: track.id });
              setQueue((q) => q.map((t) => (t.id === track.id ? { ...t, youtubeId: videoId! } : t)));
              preResolveNext();
              return;
            }
          } catch {
            /* fall through to Piped */
          }
        }
      }

      suppressToastRef.current = true;

      try {
        if (!force && track.streamUrl) {
          setPlayback({ state: "loading", message: null, trackId: track.id });
          try {
            await engine.play(track);
            if (await confirmPlaying(15000)) {
              if (attemptRef.current !== myAttempt) return;
              setPlayback({ state: "playing", message: null, trackId: track.id });
              suppressToastRef.current = false;
              preResolveNext();
              return;
            }
            throw new PlaybackFailure("playback-error", "The stream did not start", { category: "bad-data" });
          } catch {
            clearStreamCache(track.id);
          }
        }

        const tryPlayStream = async (isForce: boolean): Promise<void> => {
          setPlayback({ state: "loading", message: null, trackId: track.id });
          const stream = await resolveTrackStream(track, isForce, audioTier);
          const full: Track = {
            ...track,
            src: stream.url,
            streamUrl: stream.url,
            duration: stream.duration || track.duration,
          };
          setQueue((q) => q.map((t) => (t.id === track.id ? { ...t, src: full.src, streamUrl: full.src, duration: full.duration } : t)));
          backendRef.current = "engine";
          streamMetaRef.current = { url: stream.url, mimeType: stream.mimeType };
          await engine.play(full);
          if (await confirmPlaying(15000)) {
            if (attemptRef.current !== myAttempt) return;
            setPlayback({ state: "playing", message: null, trackId: track.id });
            preResolveNext();
            return;
          }
          throw new PlaybackFailure("playback-error", "The stream did not start", { category: "bad-data" });
        };

        try {
          await tryPlayStream(force);
          suppressToastRef.current = false;
          return;
        } catch (firstErr) {
          clearStreamCache(track.id);
          // A server wall or an unreachable network will not change on a second
          // try; show the honest error at once instead of another long wait.
          const walled =
            firstErr instanceof PlaybackFailure &&
            (firstErr.reason === "blocked" || firstErr.reason === "unreachable");
          if (!force && !walled) {
            setPlayback({ state: "loading", message: "Trying another source…", trackId: track.id });
            try {
              await tryPlayStream(true);
              suppressToastRef.current = false;
              return;
            } catch {
            }
          }

          setPlayback({ state: "loading", message: "Trying another source…", trackId: track.id });
          const diag = getLastResolveDiagnostic();
          const candidateIds: string[] = [];
          if (diag?.videoId) candidateIds.push(diag.videoId);
          if (youTubeConfigured()) {
            try {
              const res = await searchYouTube(`${track.title} ${track.artist}`, 1);
              if (res[0]?.id && !candidateIds.includes(res[0].id)) candidateIds.push(res[0].id);
            } catch {
            }
          }
          for (const ytId of candidateIds) {
            try {
              backendRef.current = "youtube";
              await engine.play({ ...track, youtubeId: ytId });
              if (await confirmPlaying(15000)) {
                if (attemptRef.current !== myAttempt) {
                  suppressToastRef.current = false;
                  return;
                }
                setPlayback({ state: "playing", message: null, trackId: track.id });
                suppressToastRef.current = false;
                preResolveNext();
                return;
              }
            } catch {
            }
          }
          throw firstErr;
        }
      } catch (err) {
        suppressToastRef.current = false;
        if (attemptRef.current !== myAttempt) return;
        const failure = err instanceof PlaybackFailure ? err : null;
        const reason: FailureReason = failure?.reason ?? "playback-error";
        const category: FailureCategory = failure?.category ?? "bad-data";
        const ownServer = !!getCustomPipedInstance();
        let message = err instanceof Error ? err.message : (mediaErrorRef.current || "");
        if (!message) message = "Playback failed";
        if (reason === "blocked")
          message = ownServer
            ? "Your server is blocked too — check it in Settings"
            : "Public song servers are blocked by YouTube right now. Add your own server in Settings or tap Retry";
        else if (reason === "unreachable")
          message = ownServer
            ? "Your song server is unreachable — check it in Settings"
            : "Song servers are unreachable — check your connection or add your own server in Settings";
        else if (reason === "no-stream" || reason === "no-match") message = "No stream found for this song";
        else message = "Audio could not load — tap Retry";

        engine.pause();
        if (attemptRef.current !== myAttempt) return;
        setPlayback({
          state: "error",
          message,
          trackId: track.id,
          reason,
          category,
          serversTried: failure?.serversTried,
          serversBlocked: failure?.serversBlocked,
        });
        toast(message);
      }
    },
    [toast, preResolveNext]
  );


  const retryPlayback = useCallback(() => {
    const { queue: q, index: i } = stateRef.current;
    const track = q[i];
    if (!track) return;
    clearStreamCache(track.id);
    clearInstanceHealth();
    // Re-check the sources first, then resolve with caches and cooldowns off.
    void refreshSourceHealth()
      .catch(() => undefined)
      .then(() => playResolved(track, true));
  }, [playResolved]);

  const startAt = useCallback(
    (q: Track[], i: number, label?: string) => {
      preResolveGenRef.current++;
      preResolveTargetRef.current = null;
      if (!q.length || i < 0 || i >= q.length) return;
      const working = [...q];
      working[i] = withOffline(q[i]);
      setQueue(working);
      setIndex(i);
      if (label !== undefined) setContextLabel(label);
      recordPlay(working[i]);
      void playResolved(working[i]);
      preResolveNext();
      trackStartRef.current = Date.now();
      currentPlayAwardedRef.current = false;
      void scrobbleNowPlaying({ title: working[i].title, artist: working[i].artist, album: working[i].album, duration: working[i].duration });
      armFrom(working, i, stateRef.current.settings.repeat);
    },
    [armFrom, recordPlay, withOffline, preResolveNext]
  );

  const playTracks = useCallback(
    (tracks: Track[], startIndex = 0, label = "") => {
      if (!tracks.length) return;
      // Playing a different queue ends Track Radio.
      if (radioSeedRef.current) {
        radioSeedRef.current = null;
        radioPlayedRef.current = new Set();
        setRadioSeed(null);
      }
      unshuffled.current = null;
      const mapped = tracks.map(withOffline);
      const i = Math.min(Math.max(0, startIndex), mapped.length - 1);
      setQueue(mapped);
      setIndex(i);
      setContextLabel(label);
      recordPlay(mapped[i]);
      void playResolved(mapped[i]);
      preResolveNext();
      trackStartRef.current = Date.now();
      currentPlayAwardedRef.current = false;
      void scrobbleNowPlaying({ title: mapped[i].title, artist: mapped[i].artist, album: mapped[i].album, duration: mapped[i].duration });
      armFrom(mapped, i, stateRef.current.settings.repeat);
    },
    [armFrom, recordPlay, withOffline, preResolveNext]
  );

  const importSharedQueue = useCallback(
    async (ids: string[], mode: "replace" | "add") => {
      const resolved: Track[] = [];
      let skipped = 0;
      for (const id of ids) {
        const t = await lookupTrack(id);
        if (t) resolved.push(t);
        else skipped++;
      }
      const mapped = resolved.map(withOffline);
      if (mode === "replace") {
        setQueue(mapped);
        setIndex(0);
        setContextLabel("Shared queue");
      } else {
        setQueue((q) => [...q, ...mapped]);
      }
      return { imported: resolved.length, skipped };
    },
    [withOffline]
  );

  const playTrackNow = useCallback(
    (track: Track) => {
      playTracks([track], 0, "Single");
      setNowPlayingOpen(true);
    },
    [playTracks]
  );

  const toggle = useCallback(() => {
    const snap = engine.getSnapshot();
    if (snap.playing) {
      engine.pause();
      return;
    }
    if (snap.trackId) {
      engine.playCurrent();
      return;
    }
    const { queue: q, index: i } = stateRef.current;
    if (q.length) startAt(q, i);
  }, [startAt]);

  const next = useCallback(() => {
    const { queue: q, index: i } = stateRef.current;
    awardListeningIfNeeded(q[i], Date.now() - trackStartRef.current);
    const { settings: s } = stateRef.current;
    if (!q.length) return;
    let ni = -1;
    if (roomIsHostRef.current) {
      const votes = roomVotesRef.current;
      const upcoming = q.map((t, idx) => ({ t, idx })).filter((x) => x.idx > i);
      let best: { idx: number; votes: number } | null = null;
      for (const u of upcoming) {
        const v = (votes[u.t.id] ?? []).length;
        if (v > 0 && (!best || v > best.votes)) best = { idx: u.idx, votes: v };
      }
      if (best) ni = best.idx;
    }
    if (ni === -1) ni = nextIndexFor(q, i, s.repeat);
    if (ni === -1) {
      engine.pause();
      try { localStorage.removeItem("chaosbit:session:v1"); } catch { /* ignore */ }
      return;
    }
    startAt(q, ni);
  }, [startAt]);

  const prev = useCallback(() => {
    const { queue: q, index: i } = stateRef.current;
    awardListeningIfNeeded(q[i], Date.now() - trackStartRef.current);
    const { settings: s } = stateRef.current;
    if (!q.length) return;
    const curTime = engine.getSnapshot().time;
    if (curTime > 3) {
      engine.seek(0);
      return;
    }
    if (i - 1 >= 0) startAt(q, i - 1);
    else if (s.repeat === "all") startAt(q, q.length - 1);
    else engine.seek(0);
  }, [startAt]);

  /**
   * AutoPlay: when nothing is left, pull more songs from the same artist and
   * keep the queue going. Returns false when the catalog had nothing new.
   */
  const autoExtend = useCallback(async (): Promise<boolean> => {
    const { queue: q } = stateRef.current;
    const radioActive = !!radioSeedRef.current;
    const seed = radioActive && radioSeedRef.current ? radioSeedRef.current : (q[stateRef.current.index] ?? q[q.length - 1]);
    if (!seed) return false;

    // Track Radio branch: related music, no repeats in this session.
    if (radioActive && radioSeedRef.current) {
      const played = radioPlayedRef.current;
      const seen = new Set<string>([...q.map((t) => t.id), ...played]);
      const hasTaste = liked.length > 0 || history.length > 0;
      let candidates: Track[] = [];
      try {
        candidates = await buildRadioCandidates(radioSeedRef.current, liked, history, hasTaste);
      } catch {
        return false;
      }
      const fresh: Track[] = [];
      for (const t of candidates) {
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        fresh.push(t);
        if (fresh.length >= 10) break;
      }
      if (!fresh.length) {
        // Nothing new: stop radio, say so once.
        radioSeedRef.current = null;
        radioPlayedRef.current = new Set();
        setRadioSeed(null);
        toast("No more related tracks found");
        return false;
      }
      const mapped = fresh.map(withOffline);
      for (const t of mapped) played.add(t.id);
      radioPlayedRef.current = new Set(played);
      startAt([...q, ...mapped], q.length);
      return true;
    }

    // Existing AutoPlay behaviour (unchanged).
    const seen = new Set(q.map((t) => t.id));
    let candidates: Track[] = [];
    try {
      if (seed.artistId) candidates = await lookupTracks(seed.artistId, 25).catch(() => [] as Track[]);
      if (candidates.length < 5) {
        const more = await searchTracks(seed.artist, 25).catch(() => [] as Track[]);
        candidates = [...candidates, ...more];
      }
    } catch {
      return false;
    }
    const fresh: Track[] = [];
    for (const t of candidates) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      fresh.push(t);
      if (fresh.length >= 10) break;
    }
    if (!fresh.length) return false;
    startAt([...q, ...fresh], q.length);
    toast(`AutoPlay added ${fresh.length} similar track${fresh.length === 1 ? "" : "s"}`);
    return true;
  }, [startAt, toast, liked, history, withOffline]);

  const startRadio = useCallback(async (track: Track) => {
    const seed = withOffline(track);
    const hasTaste = liked.length > 0 || history.length > 0;
    const played = new Set<string>([seed.id]);
    // Build related candidates; seed artist first, then taste, then genre.
    let candidates: Track[] = [];
    try {
      candidates = await buildRadioCandidates(seed, liked, history, hasTaste);
    } catch {
      candidates = [];
    }
    const related: Track[] = [];
    const seen = new Set<string>(played);
    for (const t of candidates) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      related.push(t);
      if (related.length >= 10) break;
    }
    for (const t of related) played.add(t.id);
    const queueTracks = [seed, ...related.map(withOffline)];

    radioSeedRef.current = seed;
    radioPlayedRef.current = played;
    setRadioSeed(seed);

    // Play the radio queue.
    setQueue(queueTracks);
    setIndex(0);
    setContextLabel(hasTaste ? `Radio · from ${seed.title}` : `Radio · ${seed.artist}`);
    recordPlay(queueTracks[0]);
    void playResolved(queueTracks[0]);
    preResolveNext();
    trackStartRef.current = Date.now();
    currentPlayAwardedRef.current = false;
    void scrobbleNowPlaying({ title: queueTracks[0].title, artist: queueTracks[0].artist, album: queueTracks[0].album, duration: queueTracks[0].duration });
    armFrom(queueTracks, 0, stateRef.current.settings.repeat);
  }, [liked, history, withOffline, recordPlay, playResolved, preResolveNext, armFrom]);

  const stopRadio = useCallback(() => {
    radioSeedRef.current = null;
    radioPlayedRef.current = new Set();
    setRadioSeed(null);
  }, []);

  useEffect(() => {
    engine.onAdvance = () => {
      const { queue: q, index: i } = stateRef.current;
      const cur = q[i];
      if (cur) void scrobbleTrack({ title: cur.title, artist: cur.artist, album: cur.album, duration: cur.duration }, trackStartRef.current);
      awardListeningIfNeeded(cur, 30000);
      const { settings: s } = stateRef.current;
      let ni = -1;
      if (roomIsHostRef.current) {
        const votes = roomVotesRef.current;
        const upcoming = q.map((t, idx) => ({ t, idx })).filter((x) => x.idx > i);
        let best: { idx: number; votes: number } | null = null;
        for (const u of upcoming) {
          const v = (votes[u.t.id] ?? []).length;
          if (v > 0 && (!best || v > best.votes)) best = { idx: u.idx, votes: v };
        }
        if (best) ni = best.idx;
      }
      if (ni === -1) ni = nextIndexFor(q, i, s.repeat);
      if (ni === -1) {
        if (s.autoPlay || radioSeedRef.current) {
          void autoExtend().then((ok) => {
            if (!ok) {
              engine.pause();
              if (sleepAfterTrack) { setSleepAfterTrack(false); toast("Sleep timer — stopped after track"); engine.restoreVolume(); sleepFadedRef.current = false; }
            }
          });
          return;
        }
        engine.pause();
        if (sleepAfterTrack) { setSleepAfterTrack(false); toast("Sleep timer — stopped after track"); engine.restoreVolume(); sleepFadedRef.current = false; }
        return;
      }
      setIndex(ni);
      recordPlay(q[ni]);
      trackStartRef.current = Date.now();
      currentPlayAwardedRef.current = false;
      void scrobbleNowPlaying({ title: q[ni].title, artist: q[ni].artist, album: q[ni].album, duration: q[ni].duration });
      armFrom(q, ni, s.repeat);
    };
    engine.onEnded = () => {
      const { queue: q, index: i, settings: s } = stateRef.current;
      const cur = q[i];
      if (!cur) return;
      if (s.repeat === "one") {
        engine.restart();
        recordPlay(cur);
        awardListeningIfNeeded(cur, 30000);
        currentPlayAwardedRef.current = false;
        trackStartRef.current = Date.now();
        return;
      }
      if (cur) void scrobbleTrack({ title: cur.title, artist: cur.artist, album: cur.album, duration: cur.duration }, trackStartRef.current);
      awardListeningIfNeeded(cur, 30000);
      let ni = -1;
      if (roomIsHostRef.current) {
        const votes = roomVotesRef.current;
        const upcoming = q.map((t, idx) => ({ t, idx })).filter((x) => x.idx > i);
        let best: { idx: number; votes: number } | null = null;
        for (const u of upcoming) {
          const v = (votes[u.t.id] ?? []).length;
          if (v > 0 && (!best || v > best.votes)) best = { idx: u.idx, votes: v };
        }
        if (best) ni = best.idx;
      }
      if (ni === -1) ni = nextIndexFor(q, i, s.repeat);
      if (ni === -1) {
        if (s.autoPlay || radioSeedRef.current) {
          void autoExtend().then((ok) => {
            if (!ok) {
              engine.pause();
              if (sleepAfterTrack) { setSleepAfterTrack(false); toast("Sleep timer — stopped after track"); engine.restoreVolume(); sleepFadedRef.current = false; }
            }
          });
          return;
        }
        engine.pause();
        if (sleepAfterTrack) { setSleepAfterTrack(false); toast("Sleep timer — stopped after track"); engine.restoreVolume(); sleepFadedRef.current = false; }
        return;
      }
      startAt(q, ni);
    };
    engine.onError = (message: string) => {
      const { queue: q, index: i } = stateRef.current;
      const msg = message || "Audio could not load";
      mediaErrorRef.current = msg;
      const track = q[i];
      const codeMatch = msg.match(/code (\d+)/);
      const code = codeMatch ? Number(codeMatch[1]) : undefined;
      recordPlaybackError(streamMetaRef.current?.url || track?.src || "", streamMetaRef.current?.mimeType, code, track);
      logEvent("Playback", msg, "error");
      if (!suppressToastRef.current) {
        const diag = getLastResolveDiagnostic();
        const diagFailure =
          track && diag?.trackId === track.id && (diag.reason === "blocked" || diag.reason === "unreachable")
            ? diag.reason
            : null;
        const reason: FailureReason = diagFailure ?? "playback-error";
        const category: FailureCategory = diagFailure
          ? diag?.category ?? (diagFailure === "blocked" ? "auth-wall" : "network")
          : "bad-data";
        setPlayback({
          state: "error",
          message: msg,
          trackId: track?.id ?? null,
          reason,
          category,
          serversTried: diagFailure ? diag?.serversTried : undefined,
          serversBlocked: diagFailure ? diag?.serversBlocked : undefined,
        });
        toast(msg);
      }
    };
  }, [armFrom, autoExtend, recordPlay, startAt, toast]);

  const addToQueue = useCallback(
    (track: Track) => {
      const mapped = withOffline(track);
      setQueue((q) => {
        const nextQ = [...q, mapped];
        if (q.length === stateRef.current.index + 1) armFrom(nextQ, stateRef.current.index, stateRef.current.settings.repeat);
        return nextQ;
      });
      toast(`Added “${track.title}” to queue`);
    },
    [armFrom, toast, withOffline]
  );

  const playNext = useCallback(
    (track: Track) => {
      const mapped = withOffline(track);
      setQueue((q) => {
        if (!q.length) {
          void playResolved(mapped);
          setIndex(0);
          recordPlay(mapped);
          return [mapped];
        }
        const at = stateRef.current.index;
        const nextQ = [...q.slice(0, at + 1), mapped, ...q.slice(at + 1)];
        armFrom(nextQ, at, stateRef.current.settings.repeat);
        return nextQ;
      });
      toast(`“${track.title}” plays next`);
    },
    [armFrom, recordPlay, toast, withOffline]
  );

  const removeFromQueue = useCallback((at: number) => {
    setQueue((q) => {
      if (at < stateRef.current.index) {
        setIndex((i) => Math.max(0, i - 1));
      }
      return q.filter((_, i) => i !== at);
    });
  }, []);

  const clearQueue = useCallback(() => {
    engine.pause();
    engine.armNext(null);
    setQueue([]);
    setIndex(0);
    setContextLabel("");
    try { localStorage.removeItem("chaosbit:session:v1"); } catch { /* ignore */ }
  }, []);

  /** Drops everything after the current track. The current track keeps playing. */
  const clearUpcoming = useCallback(() => {
    const { index: i } = stateRef.current;
    setQueue((q) => {
      const next = q.slice(0, i + 1);
      engine.armNext(null);
      return next;
    });
    toast("Queue cleared — this track keeps playing");
  }, [toast]);

  const toggleFollow = useCallback((artistKey: string) => {
    const key = canonArtistKey(artistKey);
    if (!key) return;
    setFollows((list) => (list.includes(key) ? list.filter((x) => x !== key) : [...list, key]));
  }, []);

  const isFollowing = useCallback((artistKey: string) => follows.includes(canonArtistKey(artistKey)), [follows]);

  const setLyricsOffset = useCallback((trackId: string, seconds: number) => {
    const clamped = Math.max(-5, Math.min(5, Math.round(seconds * 2) / 2));
    setLyricsOffsets((map) => ({ ...map, [trackId]: clamped }));
  }, []);

  const lyricsOffsetFor = useCallback((trackId: string) => lyricsOffsets[trackId] ?? 0, [lyricsOffsets]);

  /** Moves one queue row to another position, keeping the current track playing. */
  const reorderQueue = useCallback(
    (from: number, to: number) => {
      setQueue((q) => {
        if (from === to || from < 0 || to < 0 || from >= q.length || to >= q.length) return q;
        const copy = [...q];
        const [moved] = copy.splice(from, 1);
        copy.splice(to, 0, moved);
        const currentId = q[stateRef.current.index]?.id;
        const nextIndex = currentId ? copy.findIndex((t) => t.id === currentId) : stateRef.current.index;
        if (nextIndex >= 0 && nextIndex !== stateRef.current.index) setIndex(nextIndex);
        const after = copy[nextIndex + 1];
        if (after) engine.armNext(withOffline(after));
        preResolveGenRef.current++;
        preResolveTargetRef.current = null;
        window.setTimeout(() => preResolveNext(), 0);
        return copy;
      });
    },
    [withOffline, preResolveNext]
  );

  const moveInQueue = useCallback((at: number, direction: -1 | 1) => {
    setQueue((q) => {
      const to = at + direction;
      if (to < 0 || to >= q.length) return q;
      const copy = [...q];
      [copy[at], copy[to]] = [copy[to], copy[at]];
      if (stateRef.current.index === at) setIndex(to);
      else if (stateRef.current.index === to) setIndex(at);
      preResolveGenRef.current++;
      preResolveTargetRef.current = null;
      window.setTimeout(() => preResolveNext(), 0);
      return copy;
    });
  }, [preResolveNext]);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => ({ ...s, ...patch }));
  }, []);

  const setDisplayName = useCallback(
    (name: string) => {
      const trimmed = name.trim();
      if (!trimmed) {
        toast("Display name cannot be empty");
        return false;
      }
      if (!account) {
        setGuestName(trimmed);
        setGuestNameState(trimmed);
      }
      toast("Profile saved");
      return true;
    },
    [account, toast]
  );

  const awardListeningIfNeeded = useCallback(
    (track: Track | null | undefined, elapsedMs: number) => {
      if (!track || currentPlayAwardedRef.current) return;
      if (elapsedMs < 30000) return;
      currentPlayAwardedRef.current = true;
      const res = awardListeningXP(10);
      if (res.awarded > 0 && res.level) {
        setXp(res.level.total);
        if (res.level.leveledUp) toast(`Level Up! You are now Level ${res.level.newLevel} — ${res.level.title}`);
      }
    },
    [toast]
  );

  const toggleShuffle = useCallback(() => {
    const { queue: q, index: i, settings: s } = stateRef.current;
    const on = !s.shuffle;
    if (!q.length) {
      updateSettings({ shuffle: on });
      return;
    }
    if (on) {
      unshuffled.current = q;
      const cur = q[i];
      const rest = shuffleArray(q.filter((_, idx) => idx !== i));
      const nq = [cur, ...rest];
      setQueue(nq);
      setIndex(0);
      armFrom(nq, 0, s.repeat);
      toast("Shuffle on — order scrambled");
    } else {
      const orig = unshuffled.current;
      if (orig && orig.length) {
        const at = Math.max(0, orig.findIndex((t) => t.id === q[i]?.id));
        setQueue(orig);
        setIndex(at);
        armFrom(orig, at, s.repeat);
      }
      unshuffled.current = null;
      toast("Shuffle off — original order restored");
    }
    updateSettings({ shuffle: on });
  }, [armFrom, toast, updateSettings]);

  const likedIds = useMemo(() => new Set(liked.map((t) => t.id)), [liked]);

  const toggleLike = useCallback(
    (track: Track) => {
      setLiked((list) => {
        if (list.some((t) => t.id === track.id)) {
          toast(`Removed “${track.title}” from Liked`);
          return list.filter((t) => t.id !== track.id);
        }
        toast(`Liked “${track.title}”`);
        const res = awardLikeXP(track.id);
        if (res.awarded > 0 && res.level) {
          setXp(res.level.total);
          if (res.level.leveledUp) toast(`Level Up! You are now Level ${res.level.newLevel} — ${res.level.title}`);
        }
        return [{ ...track, likedAt: Date.now() }, ...list];
      });
    },
    [toast]
  );

  const isLiked = useCallback((track: Track) => likedIds.has(track.id), [likedIds]);

  const removeLikedTrack = useCallback((trackId: string) => {
    setLiked((list) => list.filter((t) => t.id !== trackId));
  }, []);

  const removeLocalTrack = useCallback((trackId: string) => {
    setLocalTracks((list) => list.filter((t) => t.id !== trackId));
  }, []);

  const updateTrackMetadata = useCallback((trackId: string, patch: Partial<Track>) => {
    setLiked((list) => list.map((t) => (t.id === trackId ? { ...t, ...patch } : t)));
    setLocalTracks((list) => list.map((t) => (t.id === trackId ? { ...t, ...patch } : t)));
    setStoredPlaylists((list) =>
      list.map((pl) => ({
        ...pl,
        tracks: pl.tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t)),
      }))
    );
  }, []);

  const createPlaylist = useCallback(
    (name: string, tracks: Track[] = [], rule?: PlaylistRule) => {
      const pl: Playlist = {
        id: uid("pl"),
        name: name.trim() || "New Playlist",
        description: "",
        tracks: rule ? [] : tracks,
        createdAt: Date.now(),
        cover: tracks[0]?.artwork,
        rule,
      };
      setStoredPlaylists((p) => [pl, ...p]);
      toast(`Created playlist “${pl.name}”`);
      const res = awardPlaylistCreateXP();
      if (res.awarded > 0 && res.level) {
        setXp(res.level.total);
        if (res.level.leveledUp) toast(`Level Up! You are now Level ${res.level.newLevel} — ${res.level.title}`);
      }
      return pl;
    },
    [toast]
  );

  const deletePlaylist = useCallback((id: string) => {
    setStoredPlaylists((p) => p.filter((pl) => pl.id !== id));
  }, []);

  const renamePlaylist = useCallback((id: string, name: string) => {
    setStoredPlaylists((p) => p.map((pl) => (pl.id === id ? { ...pl, name: name.trim() || pl.name } : pl)));
  }, []);

  const addTrackToPlaylist = useCallback(
    (playlistId: string, track: Track) => {
      let added = false;
      setStoredPlaylists((p) =>
        p.map((pl) => {
          if (pl.id !== playlistId) return pl;
          if (pl.tracks.some((t) => t.id === track.id)) return pl;
          added = true;
          if (pl.shared) {
            const t2: Track = { ...track, addedBy: userId, addedByName: displayName || guestName };
            const online = typeof navigator !== "undefined" ? navigator.onLine : true;
            if (online && pl.sharedCode) {
              void broadcastPlaylist(pl.sharedCode, "add", { track: t2 });
            }
            return {
              ...pl,
              tracks: [...pl.tracks, t2],
              cover: pl.cover ?? track.artwork,
              pendingTracks: online ? pl.pendingTracks : [...(pl.pendingTracks || []), t2],
            };
          }
          return { ...pl, tracks: [...pl.tracks, track], cover: pl.cover ?? track.artwork };
        })
      );
      const name = storedPlaylists.find((p) => p.id === playlistId)?.name ?? "playlist";
      toast(`Added to “${name}”`);
      if (added) {
        const res = awardPlaylistAddXP(playlistId, track.id);
        if (res.awarded > 0 && res.level) {
          setXp(res.level.total);
          if (res.level.leveledUp) toast(`Level Up! You are now Level ${res.level.newLevel} — ${res.level.title}`);
        }
      }
    },
    [storedPlaylists, toast, userId, displayName, guestName]
  );

  const removeTrackFromPlaylist = useCallback((playlistId: string, trackId: string) => {
    setStoredPlaylists((p) =>
      p.map((pl) => (pl.id === playlistId ? { ...pl, tracks: pl.tracks.filter((t) => t.id !== trackId) } : pl))
    );
  }, []);

  const freezePlaylist = useCallback((playlistId: string) => {
    setStoredPlaylists((p) =>
      p.map((pl) => {
        if (pl.id !== playlistId || !pl.rule) return pl;
        const tracks = buildSmartPlaylistTracks(pl.rule, {
          liked,
          history,
          playLog,
          playCounts,
          knownTracks: playlistKnownTracks,
        });
        return { ...pl, rule: undefined, tracks, cover: pl.cover ?? tracks[0]?.artwork };
      })
    );
  }, [liked, history, playLog, playCounts, playlistKnownTracks]);

  const makePlaylistCollaborative = useCallback((id: string) => {
    setStoredPlaylists((p) =>
      p.map((pl) => {
        if (pl.id !== id) return pl;
        const code = genRoomCode();
        const name = displayName || guestName || "You";
        return {
          ...pl,
          shared: true,
          sharedCode: code,
          ownerId: userId,
          ownerName: name,
          collaborators: [{ userId, name }],
          pendingTracks: [],
        };
      })
    );
    toast("Playlist is now collaborative — share the code");
  }, [userId, displayName, guestName, toast]);

  const stopSharingPlaylist = useCallback((id: string) => {
    const pl = storedPlaylists.find((p) => p.id === id);
    if (pl?.sharedCode) {
      void broadcastPlaylist(pl.sharedCode, "stop", { code: pl.sharedCode });
    }
    setStoredPlaylists((p) =>
      p.map((x) =>
        x.id === id ? { ...x, shared: false, sharedCode: undefined, collaborators: undefined, pendingTracks: undefined } : x
      )
    );
    toast("Sharing stopped — collaborators keep their copy");
  }, [storedPlaylists, toast]);

  const joinSharedPlaylist = useCallback(
    async (code: string): Promise<boolean> => {
      if (!isCollabConfigured()) {
        toast("Collaboration is not configured");
        return false;
      }
      const clean = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (clean.length < 6) {
        toast("That does not look like a share code");
        return false;
      }
      return new Promise<boolean>((resolve) => {
        let done = false;
        const unsub = subscribePlaylist(clean, {
          snapshot: (payload: any) => {
            if (done) return;
            done = true;
            const pl: Playlist = {
              id: uid(),
              name: payload?.name || "Shared playlist",
              description: "",
              tracks: Array.isArray(payload?.tracks) ? payload.tracks : [],
              createdAt: Date.now(),
              shared: true,
              sharedCode: clean,
              ownerId: payload?.ownerId,
              ownerName: payload?.ownerName,
              collaborators: payload?.collaborators,
              pendingTracks: [],
            };
            setStoredPlaylists((prev) => [...prev, pl]);
            toast("Joined shared playlist");
            unsub();
            resolve(true);
          },
        });
        void broadcastPlaylist(clean, "request-snapshot", { userId, name: displayName || guestName });
        window.setTimeout(() => {
          if (done) return;
          done = true;
          unsub();
          toast("No shared playlist found for that code");
          resolve(false);
        }, 5000);
      });
    },
    [userId, displayName, guestName, toast]
  );

  const addTrackToSharedPlaylist = useCallback(
    (playlistId: string, track: Track) => {
      setStoredPlaylists((p) =>
        p.map((pl) => {
          if (pl.id !== playlistId || !pl.shared) return pl;
          if (pl.tracks.some((t) => t.id === track.id)) return pl;
          const t2: Track = { ...track, addedBy: userId, addedByName: displayName || guestName };
          const online = typeof navigator !== "undefined" ? navigator.onLine : true;
          if (online && pl.sharedCode) {
            void broadcastPlaylist(pl.sharedCode, "add", { track: t2 });
            return { ...pl, tracks: [...pl.tracks, t2] };
          }
          return { ...pl, tracks: [...pl.tracks, t2], pendingTracks: [...(pl.pendingTracks || []), t2] };
        })
      );
    },
    [userId, displayName, guestName]
  );

  const removeTrackFromSharedPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      setStoredPlaylists((p) =>
        p.map((pl) => {
          if (pl.id !== playlistId || !pl.shared) return pl;
          const track = pl.tracks.find((t) => t.id === trackId);
          if (!track) return pl;
          if (userId !== pl.ownerId && track.addedBy !== userId) {
            toast("Only the owner or the adder can remove this track");
            return pl;
          }
          if (pl.sharedCode && (typeof navigator === "undefined" || navigator.onLine)) {
            void broadcastPlaylist(pl.sharedCode, "remove", { trackId });
          }
          return { ...pl, tracks: pl.tracks.filter((t) => t.id !== trackId) };
        })
      );
    },
    [userId, toast]
  );

  // Keep storedPlaylists ref in sync.
  useEffect(() => {
    storedPlaylistsRef.current = storedPlaylists;
  }, [storedPlaylists]);

  // Shared playlist realtime subscriptions.
  const sharedCodesKey = storedPlaylists
    .filter((p) => p.shared && p.sharedCode)
    .map((p) => p.sharedCode)
    .sort()
    .join(",");
  useEffect(() => {
    const codes = new Set(
      storedPlaylistsRef.current.filter((p) => p.shared && p.sharedCode).map((p) => p.sharedCode!)
    );
    // unsubscribe removed
    for (const [code, unsub] of sharedSubsRef.current) {
      if (!codes.has(code)) {
        unsub();
        sharedSubsRef.current.delete(code);
      }
    }
    for (const code of codes) {
      if (sharedSubsRef.current.has(code)) continue;
      const unsub = subscribePlaylist(code, {
        "request-snapshot": () => {
          const pl = storedPlaylistsRef.current.find((p) => p.sharedCode === code);
          if (pl && pl.ownerId === userId) {
            void broadcastPlaylist(code, "snapshot", {
              name: pl.name,
              tracks: pl.tracks,
              ownerId: pl.ownerId,
              ownerName: pl.ownerName,
              collaborators: pl.collaborators,
            });
          }
        },
        snapshot: (payload: any) => {
          setStoredPlaylists((prev) =>
            prev.map((pl) =>
              pl.sharedCode === code
                ? {
                    ...pl,
                    name: payload?.name || pl.name,
                    tracks: Array.isArray(payload?.tracks) ? payload.tracks : pl.tracks,
                    ownerId: payload?.ownerId ?? pl.ownerId,
                    ownerName: payload?.ownerName ?? pl.ownerName,
                    collaborators: payload?.collaborators ?? pl.collaborators,
                  }
                : pl
            )
          );
        },
        add: (payload: any) => {
          setStoredPlaylists((prev) =>
            prev.map((pl) => {
              if (pl.sharedCode !== code) return pl;
              if (pl.tracks.some((t) => t.id === payload?.track?.id)) return pl;
              return { ...pl, tracks: [...pl.tracks, payload.track] };
            })
          );
        },
        remove: (payload: any) => {
          setStoredPlaylists((prev) =>
            prev.map((pl) =>
              pl.sharedCode === code ? { ...pl, tracks: pl.tracks.filter((t) => t.id !== payload?.trackId) } : pl
            )
          );
        },
        stop: () => {
          setStoredPlaylists((prev) =>
            prev.map((pl) => (pl.sharedCode === code ? { ...pl, shared: false, sharedCode: undefined } : pl))
          );
          toast("Shared playlist stopped by owner");
        },
      });
      sharedSubsRef.current.set(code, unsub);
    }
  }, [sharedCodesKey, userId, toast]);

  // Flush pending tracks when back online.
  useEffect(() => {
    if (!network.online) return;
    for (const pl of storedPlaylistsRef.current) {
      if (!pl.shared || !pl.sharedCode || !pl.pendingTracks?.length) continue;
      for (const t of pl.pendingTracks) {
        void broadcastPlaylist(pl.sharedCode, "add", { track: t });
      }
      setStoredPlaylists((prev) =>
        prev.map((x) => (x.id === pl.id ? { ...x, pendingTracks: [] } : x))
      );
    }
  }, [network.online]);

  const enforceAutoCacheLimits = useCallback(() => {
    const limitMB = stateRef.current.settings.storageLimitMB;
    const limitBytes = limitMB == null ? Infinity : limitMB * 1024 * 1024;
    const MAX_AUTO = 20;
    // Work on a local copy.
    let map: Record<string, DownloadEntry> = { ...stateRef.current.downloads };
    const evictOne = (): boolean => {
      const auto = Object.values(map)
        .filter((d) => d.source === "auto")
        .sort((a, b) => a.savedAt - b.savedAt);
      if (!auto.length) return false;
      const total = Object.values(map).reduce((s, d) => s + (d.size || 0), 0);
      const overCount = auto.length > MAX_AUTO;
      const overSize = total > limitBytes;
      if (!overCount && !overSize) return false;
      const victim = auto[0];
      if (victim.url) URL.revokeObjectURL(victim.url);
      delete map[victim.track.id];
      void deleteDownload(victim.track.id);
      return true;
    };
    let guard = 0;
    while (guard < 1000 && evictOne()) guard++;
    setDownloads(map);
  }, []);

  const downloadTrack = useCallback(
    async (track: Track, silent = false, source: "manual" | "auto" = "manual") => {
      if (stateRef.current.downloads[track.id]) return;
      // Auto-cache gates.
      if (source === "auto") {
        if (!stateRef.current.settings.autoCache) return;
        if (tierRef.current === "saver") return;
        const net = stateRef.current.network;
        if (net.kind === "cellular" && !stateRef.current.settings.autoCacheOnMobileData) return;
      }
      // Manual on mobile data: ask once.
      if (source === "manual") {
        const net = stateRef.current.network;
        if (net.kind === "cellular" && !stateRef.current.settings.autoCacheOnMobileData) {
          if (!window.confirm("Download on mobile data?")) return;
        }
      }
      if (!silent && source === "manual") toast(`Saving “${track.title}” offline…`);
      downloadManagerRef.current?.enqueue(track, source, silent);
    },
    [toast]
  );

  const removeDownload = useCallback(
    async (trackId: string) => {
      const entry = stateRef.current.downloads[trackId];
      if (entry) {
        URL.revokeObjectURL(entry.url);
        if (entry.artworkUrl) URL.revokeObjectURL(entry.artworkUrl);
      }
      setDownloads((d) => {
        const copy = { ...d };
        delete copy[trackId];
        return copy;
      });
      downloadManagerRef.current?.cancel(trackId);
      await deleteDownload(trackId);
      toast("Removed offline copy");
    },
    [toast]
  );

  const pauseDownload = useCallback((id: string) => downloadManagerRef.current?.pause(id), []);
  const resumeDownload = useCallback((id: string) => downloadManagerRef.current?.resume(id), []);
  const cancelDownload = useCallback((id: string) => downloadManagerRef.current?.cancel(id), []);
  const retryDownload = useCallback((id: string) => downloadManagerRef.current?.retry(id), []);

  const importFiles = useCallback(
    (files: FileList | File[]) => {
      const list = [...files].filter((f) => f.type.startsWith("audio") || /\.(mp3|m4a|flac|wav|ogg|opus|aac)$/i.test(f.name));
      if (!list.length) {
        toast("No audio files found in that selection");
        return;
      }
      const added: Track[] = list.map((file) => ({
        id: uid("local"),
        title: file.name.replace(/\.[^.]+$/, ""),
        artist: "Local file",
        album: "This device",
        artwork: "",
        duration: 0,
        src: URL.createObjectURL(file),
        local: true,
      }));
      setLocalTracks((prev) => [...added, ...prev]);
      added.forEach((t) => {
        const probe = new Audio(t.src);
        probe.addEventListener("loadedmetadata", () => {
          if (isFinite(probe.duration)) {
            setLocalTracks((prev) => prev.map((x) => (x.id === t.id ? { ...x, duration: probe.duration } : x)));
          }
        });
      });
      toast(`Imported ${added.length} local track${added.length === 1 ? "" : "s"}`);
    },
    [toast]
  );

  const setSleepTimer = useCallback((minutes: number | null, mode: "minutes" | "track" = "minutes") => {
    if (minutes === null) {
      if (sleepFadedRef.current) { engine.cancelFade(); sleepFadedRef.current = false; }
      setSleepEndsAt(null);
      setSleepAfterTrack(false);
      toast("Sleep timer off");
      return;
    }
    if (mode === "track") {
      setSleepEndsAt(null);
      setSleepAfterTrack(true);
      sleepArmedIndex.current = stateRef.current.index;
      setSleepMode("track");
      toast("Will pause after this track");
      return;
    }
    setSleepAfterTrack(false);
    setSleepMode("minutes");
    setSleepEndsAt(Date.now() + minutes * 60000);
    toast(`Sleep timer set for ${minutes} min`);
  }, [toast]);

  const clearHistory = useCallback(() => {
    setHistory([]);
    setPlayCounts({});
    setArtistPlays({});
    setListenedSeconds(0);
    setPlayLog([]);
    toast("Listening history cleared");
  }, [toast]);

  useEffect(() => {
    if (!sleepEndsAt) {
      sleepFadedRef.current = false;
      return;
    }
    sleepFadedRef.current = false;
    const id = window.setInterval(() => {
      const remaining = sleepEndsAt - Date.now();
      if (remaining <= 10000 && remaining >= 2000 && !sleepFadedRef.current) {
        sleepFadedRef.current = true;
        engine.fadeOut(Math.max(2, remaining / 1000));
      }
      if (Date.now() >= sleepEndsAt) {
        engine.pause();
        engine.restoreVolume();
        setSleepEndsAt(null);
        toast("Sleep timer finished — playback paused");
        sleepFadedRef.current = false;
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [sleepEndsAt, toast]);

  // Fade out during the last 10 seconds of the track in track-mode.
  useEffect(() => {
    if (!sleepAfterTrack) { sleepFadedRef.current = false; return; }
    sleepFadedRef.current = false;
    const id = window.setInterval(() => {
      const snap = engine.getSnapshot();
      if (!snap.playing) return;
      const remaining = (snap.duration || 0) - (snap.time || 0);
      if (remaining <= 10 && remaining >= 2 && !sleepFadedRef.current) {
        sleepFadedRef.current = true;
        engine.fadeOut(Math.max(2, remaining));
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [sleepAfterTrack]);

  useEffect(() => {
    if (sleepAfterTrack && index !== sleepArmedIndex.current) {
      engine.pause();
      engine.restoreVolume();
      setSleepAfterTrack(false);
      toast("Sleep timer — stopped after track");
      sleepFadedRef.current = false;
    }
  }, [index, sleepAfterTrack, toast]);

  // load scrobble config
  useEffect(() => {
    try {
      const raw = localStorage.getItem("chaosbit:scrobble:v1");
      if (raw) setScrobbleConfig(JSON.parse(raw));
    } catch {
      /* ignore */
    }
  }, []);

  // restore offline downloads
  useEffect(() => {
    let cancelled = false;
    listDownloads()
      .then((records) => {
        if (cancelled) return;
        const map: Record<string, DownloadEntry> = {};
        for (const r of records) {
          const source = (r.source as "manual" | "auto") || "manual";
          const artworkUrl = r.artworkBlob ? URL.createObjectURL(r.artworkBlob) : undefined;
          map[r.id] = {
            url: URL.createObjectURL(r.blob),
            track: r.track,
            source,
            savedAt: r.savedAt || Date.now(),
            size: r.blob.size + (r.artworkBlob?.size || 0),
            artworkUrl,
          };
        }
        setDownloads(map);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Download manager
  useEffect(() => {
    const manager = new DownloadManager({
      getSettings: () => stateRef.current.settings,
      getUsedBytes: () => Object.values(stateRef.current.downloads).reduce((s, d) => s + d.size, 0),
      getTier: () => tierRef.current,
      onComplete: (track, blob, artworkBlob, source) => {
        const url = URL.createObjectURL(blob);
        const artworkUrl = artworkBlob ? URL.createObjectURL(artworkBlob) : undefined;
        setDownloads((d) => ({
          ...d,
          [track.id]: {
            url,
            track,
            source,
            savedAt: Date.now(),
            size: blob.size + (artworkBlob?.size || 0),
            artworkUrl,
          },
        }));
        if (source === "manual") toast(`Saved offline — ${(blob.size / 1048576).toFixed(1)} MB`);
        if (source === "auto") void enforceAutoCacheLimits();
        // Cache lyrics alongside the download when allowed.
        const cellular = stateRef.current.network.kind === "cellular";
        if (!(source === "auto" && cellular && !stateRef.current.settings.autoCacheOnMobileData)) {
          const liked = stateRef.current.liked.some((t) => t.id === track.id);
          void fetchLyrics(track, liked).catch(() => undefined);
        }
      },
      toast,
    });
    downloadManagerRef.current = manager;
    const unsub = manager.subscribe(setDownloadQueue);
    return () => {
      unsub();
      downloadManagerRef.current = null;
    };
  }, [toast, enforceAutoCacheLimits]);

  // Keep the screen awake and the AudioContext alive while playing.
  useEffect(() => {
    let lock: any = null;
    const acquire = async () => {
      try {
        if ("wakeLock" in navigator && engine.getSnapshot().playing) {
          lock = await (navigator as any).wakeLock.request("screen");
        }
      } catch {
        /* ignore */
      }
    };
    const release = () => {
      try { lock?.release?.(); } catch { /* ignore */ }
      lock = null;
    };
    const unsub = engine.subscribe(() => {
      if (engine.getSnapshot().playing) void acquire();
      else release();
    });
    const onVis = () => {
      if (document.visibilityState === "visible") {
        engine.resumeContext();
        if (engine.getSnapshot().playing) void acquire();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      if (typeof unsub === "function") (unsub as () => void)();
      document.removeEventListener("visibilitychange", onVis);
      release();
    };
  }, []);

  // Enforce auto-cache limits when storage limit changes.
  useEffect(() => {
    enforceAutoCacheLimits();
  }, [settings.storageLimitMB, enforceAutoCacheLimits]);

  // Persist session on queue/index changes (debounced).
  useEffect(() => {
    const id = window.setTimeout(() => persistSession(), 300);
    return () => window.clearTimeout(id);
  }, [queue, index, persistSession]);

  // Cancel sleep fade if playback is paused manually.
  useEffect(() => {
    let last = engine.getSnapshot().playing;
    const unsub = engine.subscribe(() => {
      const playing = engine.getSnapshot().playing;
      if (last && !playing && sleepFadedRef.current) {
        sleepFadedRef.current = false;
        engine.restoreVolume();
      }
      last = playing;
    });
    return () => { if (typeof unsub === "function") (unsub as () => void)(); };
  }, []);

  // Persist session on pause.
  useEffect(() => {
    let last = engine.getSnapshot().playing;
    const unsub = engine.subscribe(() => {
      const playing = engine.getSnapshot().playing;
      if (last && !playing) persistSession();
      last = playing;
    });
    return () => { if (typeof unsub === "function") (unsub as () => void)(); };
  }, [persistSession]);

  // Persist session on background / close.
  useEffect(() => {
    const save = () => persistSession();
    const onVis = () => { if (document.visibilityState === "hidden") save(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", save);
    let remove: (() => void) | undefined;
    void (async () => {
      try {
        const { App } = await import("@capacitor/app");
        const h = await App.addListener("appStateChange", (s: { isActive: boolean }) => {
          if (!s.isActive) save();
        });
        remove = () => h.remove();
      } catch {
        /* web: no capacitor app plugin */
      }
    })();
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", save);
      remove?.();
    };
  }, [persistSession]);

  // Re-trigger background pre-resolve when repeat/gapless changes while playing.
  useEffect(() => {
    if (engine.getSnapshot().playing) {
      preResolveGenRef.current++;
      preResolveTargetRef.current = null;
      preResolveNext();
    }
  }, [settings.repeat, settings.gapless, preResolveNext]);

  // Re-trigger when queue changes while playing (reorder etc.).
  useEffect(() => {
    if (engine.getSnapshot().playing) preResolveNext();
  }, [queue, preResolveNext]);

  // Native background playback service: keep the process alive, audio focus.
  useEffect(() => {
    const offCtrl = bgAddControlListener((e) => {
      if (e.action === "play") engine.playCurrent();
      else if (e.action === "pause") engine.pause();
      else if (e.action === "next") next();
      else if (e.action === "prev") prev();
      else if (e.action === "seek" && typeof e.position === "number") {
        engine.seek(e.position);
        const tr = currentTrack;
        if (tr) {
          const snap = engine.getSnapshot();
          void bgUpdate({
            title: tr.title,
            artist: tr.artist,
            album: tr.album,
            artworkUrl: tr.artwork,
            playing: snap.playing,
            position: e.position,
            duration: tr.duration || snap.duration,
          });
        }
      }
    });
    const offFocus = bgAddFocusListener((e) => {
      if (e.type === "loss") {
        // Permanent focus loss (call, other app): pause and remember.
        wasPlayingBeforeFocusRef.current = engine.getSnapshot().playing;
        if (engine.getSnapshot().playing) engine.pause();
      } else if (e.type === "transient") {
        wasPlayingBeforeFocusRef.current = engine.getSnapshot().playing;
        if (engine.getSnapshot().playing) engine.pause();
      } else if (e.type === "duck") {
        // Transient duck: lower volume briefly.
        if (!duckedRef.current) {
          duckedRef.current = true;
          prevVolumeRef.current = engine.getSnapshot().volume;
          engine.setVolume(Math.max(0.1, engine.getSnapshot().volume * 0.3));
        }
      } else if (e.type === "gain") {
        if (duckedRef.current) {
          engine.setVolume(prevVolumeRef.current);
          duckedRef.current = false;
        }
        if (wasPlayingBeforeFocusRef.current) {
          engine.playCurrent();
          wasPlayingBeforeFocusRef.current = false;
        }
      }
    });
    return () => {
      offCtrl();
      offFocus();
    };
  }, [next, prev]);

  // Track the engine's actual playing state for service lifecycle (pause must stop service).
  const [enginePlaying, setEnginePlaying] = useState(engine.getSnapshot().playing);
  useEffect(() => {
    const unsub = engine.subscribe(() => setEnginePlaying(engine.getSnapshot().playing));
    return () => { if (typeof unsub === "function") (unsub as () => void)(); };
  }, []);

  // Read the Android notification permission once. Background playback needs
  // it to keep the song and its controls alive when the screen is off.
  useEffect(() => {
    void (async () => {
      if (!bgIsNative()) return;
      try {
        if (localStorage.getItem("chaosbit:bg-permission-asked") === "1") bgAskedRef.current = true;
      } catch { /* ignore */ }
      setBgPermission(await bgCheckNotificationsPermission());
    })();
  }, []);

  const requestBackgroundPermission = useCallback(async () => {
    const ok = await bgRequestNotificationsPermission();
    const state = await bgCheckNotificationsPermission();
    setBgPermission(ok || state === "granted" ? "granted" : "denied");
    setBgAskOpen(false);
    bgAskedRef.current = true;
    try { localStorage.setItem("chaosbit:bg-permission-asked", "1"); } catch { /* ignore */ }
    // Post the playback notification again now that Android may show it.
    const t = stateRef.current.queue[stateRef.current.index];
    if (ok && t) {
      const snap = engine.getSnapshot();
      void bgStart({
        title: t.title,
        artist: t.artist,
        album: t.album,
        artworkUrl: t.artwork,
        playing: snap.playing,
        position: snap.time,
        duration: t.duration || snap.duration,
      });
    }
    return ok;
  }, []);

  const dismissBackgroundPermission = useCallback(() => {
    setBgAskOpen(false);
    bgAskedRef.current = true;
    try { localStorage.setItem("chaosbit:bg-permission-asked", "1"); } catch { /* ignore */ }
  }, []);

  const openBackgroundSettings = useCallback(async () => {
    await bgOpenNotificationSettings();
    setBgPermission(await bgCheckNotificationsPermission());
  }, []);

  // Ask on the first song only: that is when background playback starts to
  // matter, and a modal on a cold start would get in the way of browsing.
  useEffect(() => {
    if (!currentTrack) return;
    if (bgPermission !== "prompt" || bgAskedRef.current) return;
    setBgAskOpen(true);
  }, [currentTrack?.id, bgPermission]);

  // Start/stop the native foreground service with the loaded track. A paused
  // track still keeps the foreground service and notification alive.
  useEffect(() => {
    if (!currentTrack) {
      void bgStop();
      return;
    }
    const snap = engine.getSnapshot();
    void bgStart({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album,
      artworkUrl: currentTrack.artwork,
      playing: enginePlaying,
      position: snap.time,
      duration: currentTrack.duration || snap.duration,
    });
  }, [currentTrack?.id]);

  useEffect(() => {
    void (async () => {
      try {
        const { Capacitor } = await import("@capacitor/core");
        if (!Capacitor.isNativePlatform()) return;
        const { bgGetAutoplay } = await import("../lib/backgroundAudio");
        const ap = await bgGetAutoplay();
        if (!ap) return;
        const { queue: q, index: i } = stateRef.current;
        if (!q.length) return;
        startAt(q, i);
      } catch {
        /* ignore */
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!currentTrack) return;
    const snap = engine.getSnapshot();
    void bgUpdate({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album,
      artworkUrl: currentTrack.artwork,
      playing: enginePlaying,
      position: snap.time,
      duration: currentTrack.duration || snap.duration,
    });
  }, [currentTrack?.id, enginePlaying]);

  useEffect(() => {
    if (roomMode !== "hosting" || !roomChannelRef.current) return;
    const ct = currentTrack;
    const snap = engine.getSnapshot();
    const msg: RoomPlayback = {
      track: ct ? { id: ct.id, title: ct.title, artist: ct.artist, album: ct.album, artwork: ct.artwork, duration: ct.duration, youtubeId: ct.youtubeId } : null,
             positionSeconds: snap.time ?? 0,
      playing: !!snap.playing,
      sentAt: Date.now(),
    };
    try { roomChannelRef.current.send({ type: "broadcast", event: "playback", payload: msg }); } catch { /* ignore */ }
  }, [roomMode, currentTrack?.id, enginePlaying]);

  // Keep audio playing when backgrounded/screen locked: never pause. If the
  // AudioContext is suspended by the OS, fall back to the plain <audio> direct
  // path while backgrounded and restore the graph path on foreground return,
  // without restarting the current track.
  const bgSwitchedToDirectRef = useRef(false);
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        if (engine.getSnapshot().playing && !engine.isDirectMode() && engine.isContextSuspended()) {
          const t = engine.getSnapshot().time;
          const track = currentTrack;
          if (track) {
            bgSwitchedToDirectRef.current = true;
            void engine.playDirect(track).then(() => { try { engine.seek(t); } catch { /* ignore */ } });
          }
        }
      } else {
        if (bgSwitchedToDirectRef.current) {
          bgSwitchedToDirectRef.current = false;
          const t = engine.getSnapshot().time;
          const track = currentTrack;
          if (track) {
            void engine.play(track).then(() => { try { engine.seek(t); } catch { /* ignore */ } });
          }
        } else {
          engine.resumeContext();
        }
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [currentTrack]);

  // persist library
  useEffect(() => {
    const payload: Persisted = {
      liked,
      playlists: storedPlaylists,
      history,
      playCounts,
      artistPlays,
      listenedSeconds,
      settings,
      follows,
      playLog,
    };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      /* storage full */
    }
  }, [liked, storedPlaylists, history, playCounts, artistPlays, listenedSeconds, settings, follows, playLog]);

  // follows on this device, for the artist pages
  useEffect(() => {
    try {
      localStorage.setItem(FOLLOWS_KEY, JSON.stringify(follows));
    } catch {
      /* storage full */
    }
  }, [follows]);

  // sleep timer survives a restart
  useEffect(() => {
    try {
      localStorage.setItem(SLEEP_KEY, JSON.stringify({ endsAt: sleepEndsAt, afterTrack: sleepAfterTrack }));
    } catch {
      /* storage full */
    }
  }, [sleepEndsAt, sleepAfterTrack]);

  useEffect(() => {
    try {
      localStorage.setItem(OFFSET_KEY, JSON.stringify(lyricsOffsets));
    } catch {
      /* storage full */
    }
  }, [lyricsOffsets]);

  // light / dark / follow the system
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const apply = () => {
      const resolved = settings.theme === "system" ? (media.matches ? "light" : "dark") : settings.theme;
      document.documentElement.dataset.theme = resolved;
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [settings.theme]);

  // app theme: one named UI design at a time (see src/lib/themes.ts).
  // The design layer is a stylesheet injected only while that theme is active.
  useEffect(() => {
    const theme = appThemeFor(settings.skin);
    document.documentElement.dataset.skin = theme.id;

    const layerId = "chaosbit-skin-layer";
    let layer = document.getElementById(layerId) as HTMLStyleElement | null;
    if (theme.css) {
      if (!layer) {
        layer = document.createElement("style");
        layer.id = layerId;
        document.head.appendChild(layer);
      }
      if (layer.textContent !== theme.css) layer.textContent = theme.css;
    } else if (layer) {
      layer.remove();
    }

    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme.swatch.bg);
  }, [settings.skin]);

  // liquid-glass intensity for the floating nav bar
  useEffect(() => {
    document.documentElement.style.setProperty("--nav-glass", (settings.navGlass / 100).toFixed(2));
  }, [settings.navGlass]);

  // artwork resolution follows the active network profile
  useEffect(() => {
    setArtworkSize(audioTier === "high" ? 600 : audioTier === "balanced" ? 300 : 100);
  }, [audioTier]);

  // engine settings sync
  useEffect(() => {
    engine.setVolume(settings.volume);
    engine.setMuted(settings.muted);
  }, [settings.volume, settings.muted]);
  useEffect(() => engine.setSpeed(settings.speed), [settings.speed]);
  useEffect(() => engine.setCrossfade(settings.crossfade), [settings.crossfade]);
  useEffect(() => engine.setGapless(settings.gapless), [settings.gapless]);
  useEffect(() => engine.setSkipSilence(settings.skipSilence), [settings.skipSilence]);
  useEffect(() => engine.setEq(settings.eqGains, settings.eqEnabled), [settings.eqGains, settings.eqEnabled]);
  useEffect(() => engine.setNormalize(settings.normalize), [settings.normalize]);

  // Restore the last session on launch, staying PAUSED.
  useEffect(() => {
    if (!restoredSession || !restoredSession.queue.length) return;
    let cancelled = false;
    (async () => {
      const age = Date.now() - (restoredSession.savedAt || Date.now());
      const ageOk = age < 7 * 24 * 60 * 60 * 1000;
      const basePos = ageOk ? (restoredSession.positionSeconds || 0) : 0;
      const q = restoredSession.queue;
      const idx = Math.min(Math.max(0, restoredSession.index || 0), q.length - 1);
      setQueue(q);
      setIndex(idx);
      const tryLoad = async (i: number): Promise<boolean> => {
        if (cancelled || i >= q.length) return false;
        const track = q[i];
        let pos = i === idx ? basePos : 0;
        if (track.duration && pos > track.duration - 10) pos = 0;
        if (pos < 0 || !Number.isFinite(pos)) pos = 0;
        const cached = stateRef.current.downloads[track.id];
        if (cached?.url) {
          try {
            backendRef.current = "engine";
            await engine.play({ ...track, src: cached.url }, false);
            await new Promise((r) => setTimeout(r, 700));
            if (cancelled) return true;
            if (pos > 0) engine.seek(pos);
            setIndex(i);
            return true;
          } catch {
            return tryLoad(i + 1);
          }
        }
        try {
          const stream = await resolveTrackStream(track, false, tierRef.current);
          const full = { ...track, src: stream.url, streamUrl: stream.url, duration: stream.duration || track.duration };
          if (cancelled) return true;
          setQueue((prev) => prev.map((t) => (t.id === track.id ? { ...t, src: full.src, streamUrl: full.src, duration: full.duration } : t)));
          backendRef.current = "engine";
          await engine.play(full, false);
          await new Promise((r) => setTimeout(r, 700));
          if (cancelled) return true;
          if (pos > 0) engine.seek(pos);
          setIndex(i);
          return true;
        } catch {
          return tryLoad(i + 1);
        }
      };
      const ok = await tryLoad(idx);
      if (cancelled) return;
      if (!ok) {
        setPlayback({ state: "error", message: "Couldn't reload this track — tap Retry", trackId: q[idx]?.id ?? null, reason: "playback-error", category: "bad-data" });
      } else {
        try { engine.pause(); } catch { /* ignore */ }
        setPlayback({ state: "idle", message: null, trackId: q[idx]?.id ?? null });
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // One health check on app start, so the ranked source list is fresh
  // without a background timer.
  useEffect(() => {
    void refreshSourceHealth().catch(() => undefined);
  }, []);

  // keep the unified playback snapshot in sync with the audio engine
  useEffect(() => {
    const unsub = engine.subscribe(() => {
      setPlaybackSnapshot(engine.getSnapshot());
    });
    setPlaybackSnapshot(engine.getSnapshot());
    return () => {
      unsub();
    };
  }, []);

  // listen-time accounting + media session state
  useEffect(() => {
    let last = false;
    const unsub = engine.subscribe(() => {
      const playing = engine.getSnapshot().playing;
      if (playing !== last) {
        last = playing;
        if ("mediaSession" in navigator) {
          const hasTrack = !!stateRef.current.queue[stateRef.current.index];
          navigator.mediaSession.playbackState = !hasTrack ? "none" : playing ? "playing" : "paused";
        }
      }
    });
    const timer = window.setInterval(() => {
      const playingNow = engine.getSnapshot().playing;
      if (playingNow) setListenedSeconds((s) => s + 5);
      try {
        const snap = engine.getSnapshot();
        const tr = stateRef.current.queue[stateRef.current.index];
        if (playingNow && tr && !stateRef.current.downloads[tr.id]) {
          const dur = tr.duration || 0;
          const time = snap.time || 0;
          if (time >= 30 || (dur > 0 && time >= dur * 0.9)) {
            void downloadTrack(tr, true, "auto");
          }
        }
        if (tr) {
          void bgUpdate({
            title: tr.title,
            artist: tr.artist,
            album: tr.album,
            artworkUrl: tr.artwork,
            playing: snap.playing,
            position: snap.time,
            duration: tr.duration || snap.duration,
          });
        }
      } catch {
        /* ignore */
      }
      try {
        persistSession();
      } catch {
        /* ignore */
      }
    }, 5000);
    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, [downloadTrack]);

  // Lock-screen / hardware media controls. A full media session keeps the
  // browser audio element playing when the screen is off or the tab is hidden,
  // and gives the system a title, artwork, progress bar and working buttons.
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const session = navigator.mediaSession;
    const t = currentTrack;
    if (t) {
      const sizes = ["96x96", "128x128", "192x192", "256x256", "384x384", "512x512"];
      session.metadata = new MediaMetadata({
        title: t.title,
        artist: t.artist,
        album: t.album,
        artwork: t.artwork
          ? sizes.map((size) => ({ src: t.artwork as string, sizes: size, type: "image/jpeg" }))
          : [],
      });
    } else {
      session.metadata = null;
    }

    // Each action is set on its own: one unsupported action must not stop the others.
    const set = (action: MediaSessionAction, handler: MediaSessionActionHandler | null) => {
      try {
        session.setActionHandler(action, handler);
      } catch {
        /* unsupported action */
      }
    };
    const seekTo = (time: number) => {
      engine.seek(Math.max(0, time));
      const tr = stateRef.current.queue[stateRef.current.index];
      if (tr) {
        const snap = engine.getSnapshot();
        void bgUpdate({
          title: tr.title,
          artist: tr.artist,
          album: tr.album,
          artworkUrl: tr.artwork,
          playing: snap.playing,
          position: Math.max(0, time),
          duration: tr.duration || snap.duration,
        });
      }
    };

    set("play", () => engine.playCurrent());
    set("pause", () => engine.pause());
    set("stop", () => { engine.pause(); engine.seek(0); });
    set("nexttrack", () => next());
    set("previoustrack", () => prev());
    set("seekto", (d) => { if (d.seekTime != null) seekTo(d.seekTime); });
    set("seekbackward", (d) => engine.nudge(-(d.seekOffset ?? 10)));
    set("seekforward", (d) => engine.nudge(d.seekOffset ?? 10));

    if (!t) session.playbackState = "none";
    else session.playbackState = engine.getSnapshot().playing ? "playing" : "paused";
  }, [currentTrack?.id, next, prev]);

  // Keep the system progress bar in step with the song. Without this the
  // lock-screen slider stays at 0, and some systems drop the media session.
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const session = navigator.mediaSession;
    if (typeof session.setPositionState !== "function") return;
    let lastPush = 0;
    const push = () => {
      const snap = engine.getSnapshot();
      const tr = stateRef.current.queue[stateRef.current.index];
      const duration = snap.duration || tr?.duration || 0;
      if (!tr || !Number.isFinite(duration) || duration <= 0) return;
      const position = Math.min(Math.max(0, snap.time || 0), duration);
      try {
        session.setPositionState({ duration, playbackRate: 1, position });
      } catch {
        /* invalid state, try again on the next tick */
      }
    };
    push();
    const unsub = engine.subscribe(() => {
      const now = performance.now();
      if (now - lastPush < 900) return;
      lastPush = now;
      push();
    });
    return () => {
      if (typeof unsub === "function") (unsub as () => void)();
    };
  }, [currentTrack?.id]);

  // dynamic artwork-driven theming
  useEffect(() => {
    const root = document.documentElement;
    // Artwork colours go to --art-accent; the UI accent stays the fixed brand pink.
    if (!settings.dynamicTheme || !currentTrack?.artwork) {
      root.style.setProperty("--art-accent", "#ff5277");
      root.style.setProperty("--art-accent-2", "#f2c14e");
      setPalette({ accent: "#ff5277", secondary: "#f2c14e" });
      return;
    }
    let cancelled = false;
    extractPalette(currentTrack.artwork).then((p) => {
      if (cancelled) return;
      root.style.setProperty("--art-accent", p.accent);
      root.style.setProperty("--art-accent-2", p.secondary);
      setPalette({ accent: p.accent, secondary: p.secondary });
    });
    return () => {
      cancelled = true;
    };
  }, [currentTrack?.id, currentTrack?.artwork, settings.dynamicTheme]);

  // keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target && /INPUT|TEXTAREA|SELECT/.test(target.tagName)) return;
      switch (e.key) {
        case " ":
          e.preventDefault();
          toggle();
          break;
        case "ArrowRight":
          if (e.shiftKey) next();
          else engine.nudge(5);
          break;
        case "ArrowLeft":
          if (e.shiftKey) prev();
          else engine.nudge(-5);
          break;
        case "ArrowUp":
          e.preventDefault();
          updateSettings({ volume: Math.min(1, +(settings.volume + 0.05).toFixed(2)) });
          break;
        case "ArrowDown":
          e.preventDefault();
          updateSettings({ volume: Math.max(0, +(settings.volume - 0.05).toFixed(2)) });
          break;
        case "m":
          updateSettings({ muted: !settings.muted });
          break;
        case "l":
          if (stateRef.current.queue[stateRef.current.index]) toggleLike(stateRef.current.queue[stateRef.current.index]);
          break;
        case "s":
          toggleShuffle();
          break;
        case "r":
          updateSettings({
            repeat: settings.repeat === "off" ? "all" : settings.repeat === "all" ? "one" : "off",
          });
          break;
        case "n":
          setNowPlayingOpen((v) => !v);
          break;
        case "q":
          setQueueOpen((v) => !v);
          break;
        case "Escape":
          setNowPlayingOpen(false);
          setQueueOpen(false);
          setEqOpen(false);
          break;
        default:
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev, settings.muted, settings.repeat, settings.volume, toggle, toggleLike, toggleShuffle, updateSettings]);

  const backupToCloud = useCallback(async () => {
    if (!cloudConfigured || cloudBusy) return;
    setCloudBusy(true);
    setCloudError(null);
    try {
      const snapshot: LibrarySnapshot = {
        liked,
        playlists: storedPlaylists,
        history,
        playCounts,
        artistPlays,
        listenedSeconds,
        settings,
        follows,
        session: readSessionState(),
      };
      const token = await ensureAccessToken();
      const at = await putLibrary(snapshot, token ?? undefined);
      const stamp = Date.parse(at) || Date.now();
      setLastSync(stamp);
      writeLastSync(stamp);
      toast("Library backed up to Supabase");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Backup failed";
      setCloudError(message);
      toast(message);
    } finally {
      setCloudBusy(false);
    }
  }, [artistPlays, cloudBusy, follows, history, liked, listenedSeconds, playCounts, storedPlaylists, settings, toast]);

  const restoreFromCloud = useCallback(async () => {
    if (!cloudConfigured || cloudBusy) return;
    setCloudBusy(true);
    setCloudError(null);
    try {
      const result = await getLibrary((await ensureAccessToken()) ?? undefined);
      const data = result.snapshot;
      if (!data) {
        toast("No cloud backup found yet");
        return;
      }
      setLiked(data.liked);
      setStoredPlaylists(data.playlists);
      setHistory(data.history);
      setPlayCounts(data.playCounts);
      setArtistPlays(data.artistPlays);
      setListenedSeconds(data.listenedSeconds);
      if (data.settings) setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
      if (data.follows?.length) setFollows(data.follows);
      const stamp = result.savedAt ?? Date.now();
      setLastSync(stamp);
      writeLastSync(stamp);
      toast(`Restored ${data.liked.length} likes · ${data.playlists.length} playlists from the cloud`);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Restore failed";
      setCloudError(message);
      toast(message);
    } finally {
      setCloudBusy(false);
    }
  }, [cloudBusy, toast]);

  const linkSyncCode = useCallback(
    (code: string) => {
      const clean = adoptSyncCode(code);
      if (!clean) return false;
      setSyncCode(clean);
      setLastSync(null);
      setCloudError(null);
      toast("Sync code updated — restore to pull that library down");
      return true;
    },
    [toast]
  );

  const serializeLibrary = useCallback(() => {
    return JSON.stringify({
      liked,
      playlists: storedPlaylists,
      history,
      playCounts,
      artistPlays,
      listenedSeconds,
      settings,
      follows,
    });
  }, [artistPlays, follows, history, liked, listenedSeconds, playCounts, storedPlaylists, settings]);

  const applySnapshot = useCallback((data: LibrarySnapshot) => {
    setLiked(data.liked ?? []);
    setStoredPlaylists(data.playlists ?? []);
    setHistory(data.history ?? []);
    setPlayCounts(data.playCounts ?? {});
    setArtistPlays(data.artistPlays ?? {});
    setListenedSeconds(data.listenedSeconds ?? 0);
    if (data.settings) setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
    if (data.follows?.length) setFollows(data.follows);
  }, []);

  const replaceLibrary = useCallback((data: LibrarySnapshot) => {
    applySnapshot(data);
    toast("Library restored from file");
  }, [applySnapshot, toast]);

  const mergeLibrary = useCallback((data: LibrarySnapshot, restoreSettings: boolean) => {
    const byId = (list: Track[]) => {
      const m = new Map<string, Track>();
      for (const t of list) if (t?.id) m.set(t.id, t);
      return m;
    };
    setLiked((prev) => {
      const m = byId(prev);
      for (const t of data.liked ?? []) if (t?.id && !m.has(t.id)) m.set(t.id, t);
      return [...m.values()];
    });
    setStoredPlaylists((prev) => {
      const byPlaylistId = new Map(prev.map((p) => [p.id, p]));
      for (const p of data.playlists ?? []) {
        if (!p?.id) continue;
        const existing = byPlaylistId.get(p.id);
        if (!existing || (p.createdAt ?? 0) > (existing.createdAt ?? 0)) byPlaylistId.set(p.id, p);
      }
      // Add playlists with new ids.
      const result = [...byPlaylistId.values()];
      return result;
    });
    setHistory((prev) => {
      const m = byId(prev);
      for (const t of data.history ?? []) if (t?.id && !m.has(t.id)) m.set(t.id, t);
      return [...m.values()];
    });
    setPlayCounts((prev) => {
      const next = { ...prev };
      for (const [id, count] of Object.entries(data.playCounts ?? {})) {
        next[id] = Math.max(next[id] ?? 0, count ?? 0);
      }
      return next;
    });
    setArtistPlays((prev) => {
      const next = { ...prev };
      for (const [id, count] of Object.entries(data.artistPlays ?? {})) {
        next[id] = Math.max(next[id] ?? 0, count ?? 0);
      }
      return next;
    });
    setListenedSeconds((prev) => Math.max(prev, data.listenedSeconds ?? 0));
    if (restoreSettings && data.settings) setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
    if (data.follows?.length) {
      setFollows((prev) => [...new Set([...prev, ...data.follows!])]);
    }
    toast("Library merged from file");
  }, [toast]);

  const exportLibraryFile = useCallback(async () => {
    const snapshot = {
      format: "chaosbit-library",
      version: 1,
      exportedAt: new Date().toISOString(),
      device: deviceLabel(),
      liked,
      playlists: storedPlaylists,
      history,
      playCounts,
      artistPlays,
      listenedSeconds,
      settings,
      follows,
    };
    const json = JSON.stringify(snapshot, null, 2);
    const fileName = "chaosbit-library-v1.json";
    try {
      const { Filesystem, Directory, Encoding } = await import("@capacitor/filesystem");
      const { Share } = await import("@capacitor/share");
      let uri: string | null = null;
      try {
        const res = await Filesystem.writeFile({ path: fileName, data: json, directory: Directory.Cache, encoding: Encoding.UTF8 });
        uri = res.uri;
      } catch {
        uri = null;
      }
      if (uri) {
        try {
          await Share.share({ title: "ChaosBit library backup", files: [uri], dialogTitle: "Save or share backup" });
          toast("Library backed up to file");
          return;
        } catch {
          /* fall through to web download */
        }
      }
    } catch {
      /* not native — fall through */
    }
    try {
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      URL.revokeObjectURL(url);
      toast("Library backed up to file");
    } catch {
      toast("Could not export library");
    }
  }, [artistPlays, follows, history, liked, listenedSeconds, playCounts, settings, storedPlaylists, toast]);

  const canPushOnNetwork = useCallback(() => {
    const net = stateRef.current.network;
    const s = stateRef.current.settings;
    if (net.saveData) return false;
    if (net.kind === "cellular" && !s.autoCacheOnMobileData) return false;
    return true;
  }, []);

  const pushLibraryNow = useCallback(async () => {
    if (!cloudConfigured) return;
    if (!localStorage.getItem("chaosbit:sync-code")) return;
    if (!canPushOnNetwork()) return;
    setCloudBusy(true);
    setCloudError(null);
    try {
      const snapshot: LibrarySnapshot = {
        liked,
        playlists: storedPlaylists,
        history,
        playCounts,
        artistPlays,
        listenedSeconds,
        settings,
        follows,
        session: readSessionState(),
      };
      const token = await ensureAccessToken();
      const at = await putLibrary(snapshot, token ?? undefined);
      const stamp = Date.parse(at) || Date.now();
      setLastSync(stamp);
      writeLastSync(stamp);
      dirtyRef.current = false;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Push failed";
      const reason = /fetch|network|offline/i.test(message) ? "offline" : message;
      setCloudError(reason);
    } finally {
      setCloudBusy(false);
    }
  }, [artistPlays, canPushOnNetwork, follows, history, liked, listenedSeconds, playCounts, storedPlaylists, settings]);

  const pullLibraryNow = useCallback(async () => {
    if (!cloudConfigured) return;
    if (!localStorage.getItem("chaosbit:sync-code")) return;
    setCloudBusy(true);
    setCloudError(null);
    try {
      const token = await ensureAccessToken();
      const { snapshot, savedAt } = await getLibrary(token ?? undefined);
      const localLast = readLastSync();
      const remoteSess = snapshot?.session ?? null;
      const localSess = readSessionState();
      if (remoteSess && remoteSess.savedAt > (localSess?.savedAt ?? 0) && remoteSess.savedAt > readDismissedSession()) {
        setRemoteSession(remoteSess);
      } else if (!remoteSess || remoteSess.savedAt <= (localSess?.savedAt ?? 0)) {
        setRemoteSession(null);
      }
      if (snapshot && savedAt && (!localLast || savedAt > localLast)) {
        const wasDirty = dirtyRef.current;
        applyingRemoteRef.current = true;
        applySnapshot(snapshot);
        applyingRemoteRef.current = false;
        writeLastSync(savedAt);
        setLastSync(savedAt);
        dirtyRef.current = false;
        if (wasDirty) toast("Remote library was newer; replaced local copy");
      } else if (savedAt && localLast && savedAt < localLast) {
        if (canPushOnNetwork()) await pushLibraryNow();
      } else if (!snapshot && dirtyRef.current && canPushOnNetwork()) {
        await pushLibraryNow();
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : "Sync failed";
      const reason = /fetch|network|offline/i.test(message) ? "offline" : message;
      setCloudError(reason);
    } finally {
      setCloudBusy(false);
    }
  }, [applySnapshot, canPushOnNetwork, pushLibraryNow, toast]);

  const syncNow = useCallback(async () => {
    await pullLibraryNow();
    if (dirtyRef.current) await pushLibraryNow();
  }, [pullLibraryNow, pushLibraryNow]);

  const dismissRemoteSession = useCallback(() => {
    if (remoteSession) writeDismissedSession(remoteSession.savedAt);
    setRemoteSession(null);
  }, [remoteSession]);

  const resumeRemoteSession = useCallback(async () => {
    const session = remoteSession;
    if (!session) return;
    const age = Date.now() - session.savedAt;
    if (age >= 7 * 24 * 60 * 60 * 1000) {
      toast("That session is no longer available");
      writeDismissedSession(session.savedAt);
      setRemoteSession(null);
      return;
    }
    const originalQueue = stateRef.current.queue;
    const originalIndex = stateRef.current.index;
    const q = session.queue;
    const idx = Math.min(Math.max(0, session.index || 0), q.length - 1);
    const basePos = session.positionSeconds || 0;
    setQueue(q);
    setIndex(idx);
    let cancelled = false;
    const tryLoad = async (i: number): Promise<boolean> => {
      if (cancelled || i >= q.length) return false;
      const track = q[i];
      let pos = i === idx ? basePos : 0;
      if (track.duration && pos > track.duration - 10) pos = 0;
      if (pos < 0 || !Number.isFinite(pos)) pos = 0;
      const cached = stateRef.current.downloads[track.id];
      if (cached?.url) {
        try {
          backendRef.current = "engine";
          await engine.play({ ...track, src: cached.url, artwork: cached.artworkUrl ?? track.artwork }, false);
          await new Promise((r) => setTimeout(r, 700));
          if (cancelled) return true;
          if (pos > 0) engine.seek(pos);
          setIndex(i);
          return true;
        } catch {
          return tryLoad(i + 1);
        }
      }
      try {
        const stream = await resolveTrackStream(track, false, tierRef.current);
        const full = { ...track, src: stream.url, streamUrl: stream.url, duration: stream.duration || track.duration };
        if (cancelled) return true;
        setQueue((prev) => prev.map((t) => (t.id === track.id ? { ...t, src: full.src, streamUrl: full.src, duration: full.duration } : t)));
        backendRef.current = "engine";
        await engine.play(full, false);
        await new Promise((r) => setTimeout(r, 700));
        if (cancelled) return true;
        if (pos > 0) engine.seek(pos);
        setIndex(i);
        return true;
      } catch {
        return tryLoad(i + 1);
      }
    };
    try {
      const ok = await tryLoad(idx);
      if (cancelled) return;
      if (!ok) {
        setQueue(originalQueue);
        setIndex(originalIndex);
        toast("That session is no longer available");
        writeDismissedSession(session.savedAt);
        setRemoteSession(null);
        return;
      }
      try { engine.pause(); } catch { /* ignore */ }
      setPlayback({ state: "idle", message: null, trackId: q[idx]?.id ?? null });
      persistSession();
      setRemoteSession(null);
    } catch {
      setQueue(originalQueue);
      setIndex(originalIndex);
      toast("That session is no longer available");
      writeDismissedSession(session.savedAt);
      setRemoteSession(null);
    }
  }, [remoteSession, toast, persistSession, tierRef]);

  const scheduleAutoPush = useCallback(() => {
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      if (dirtyRef.current) void pushLibraryNow();
    }, 10000);
  }, [pushLibraryNow]);

  // Debounced auto-push after local library changes.
  useEffect(() => {
    if (!readyRef.current || applyingRemoteRef.current) return;
    const snap = serializeLibrary();
    if (prevSnapshotRef.current === null) {
      prevSnapshotRef.current = snap;
      return;
    }
    if (prevSnapshotRef.current === snap) return;
    prevSnapshotRef.current = snap;
    dirtyRef.current = true;
    scheduleAutoPush();
  }, [liked, storedPlaylists, history, playCounts, artistPlays, listenedSeconds, settings, follows, serializeLibrary, scheduleAutoPush]);

  // Auto cloud sync: pull on launch + foreground return.
  useEffect(() => {
    if (!cloudConfigured) {
      readyRef.current = true;
      prevSnapshotRef.current = serializeLibrary();
      return;
    }
    let cancelled = false;
    void (async () => {
      await pullLibraryNow();
      if (cancelled) return;
      readyRef.current = true;
      prevSnapshotRef.current = serializeLibrary();
    })();
    const onVis = () => {
      if (document.visibilityState === "visible") void pullLibraryNow();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVis);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signInWithGoogle = useCallback(async () => {
    if (!authConfigured) {
      toast("Supabase auth is not configured in this build");
      return;
    }
    try {
      await startGoogleSignIn();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not start Google sign-in");
    }
  }, [toast]);

  const signOutAccount = useCallback(async () => {
    await signOutSession();
    setAccount(null);
    logEvent("General", "Signed out");
    toast("Signed out");
  }, [toast]);

  /** Sign out first so the old account cannot linger, then ask Google to pick. */
  const switchGoogleAccount = useCallback(async () => {
    if (!authConfigured) {
      toast("Supabase auth is not configured in this build");
      return;
    }
    await signOutSession();
    setAccount(null);
    setLastSync(null);
    try {
      await startGoogleSignIn({ selectAccount: true });
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not start Google sign-in");
    }
  }, [toast]);

  const navigate = useCallback((nextView: ViewState) => {
    setNavStack((s) => [...s, nextView]);
  }, []);

  const goBack = useCallback(() => {
    setNavStack((s) => (s.length > 1 ? s.slice(0, -1) : s));
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      liked,
      likedIds,
      playlists,
      history,
      playCounts,
      artistPlays,
      listenedSeconds,
      downloads,
      downloadQueue,
      pauseDownload,
      resumeDownload,
      cancelDownload,
      retryDownload,
      localTracks,
      settings,
      palette,
      network,
      audioTier,
      queue,
      index,
      currentTrack,
      contextLabel,
      view,
      navDepth: navStack.length,
             queueOpen,
       nowPlayingOpen,
       eqOpen,
      sleepEndsAt,
      sleepMode,
      toasts,
      bgPermission,
      bgAskOpen,
      requestBackgroundPermission,
      dismissBackgroundPermission,
      openBackgroundSettings,
      cloud: { configured: cloudConfigured, syncCode, lastSync, busy: cloudBusy, error: cloudError },
      backupToCloud,
      restoreFromCloud,
      exportLibraryFile,
      replaceLibrary,
      mergeLibrary,
      linkSyncCode,
      syncNow,
      remoteSession,
      resumeRemoteSession,
      dismissRemoteSession,
      authConfigured,
      account,
      userId,
      displayName,
      setDisplayName,
      xp,
      signInWithGoogle,
      signOutAccount,
      switchGoogleAccount,
      navigate,
      goBack,
      setQueueOpen,
             setNowPlayingOpen,
       setEqOpen,
      toast,
            playTracks,
      importSharedQueue,
      playback, retryPlayback,
      playTrackNow,
      toggle,
      next,
      prev,
      seek: (s: number) => {
        engine.seek(s);
        const tr = currentTrack;
        if (tr) {
          const snap = engine.getSnapshot();
          void bgUpdate({
            title: tr.title,
            artist: tr.artist,
            album: tr.album,
            artworkUrl: tr.artwork,
            playing: snap.playing,
            position: s,
            duration: tr.duration || snap.duration,
          });
        }
      },
      nudge: (d: number) => {
        engine.nudge(d);
      },
      addToQueue,
      playNext,
      removeFromQueue,
      clearQueue,
      clearUpcoming,
      autoExtend,
      startRadio,
      stopRadio,
      radioSeed,
      follows,
      toggleFollow,
      isFollowing,
      playLog,
      lyricsOffsetFor,
      setLyricsOffset,
      reorderQueue,
      moveInQueue,
      updateSettings,
      toggleLike,
      isLiked,
      removeLikedTrack,
      removeLocalTrack,
      updateTrackMetadata,
      createPlaylist,
      deletePlaylist,
      renamePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      freezePlaylist,
      makePlaylistCollaborative,
      stopSharingPlaylist,
      joinSharedPlaylist,
      addTrackToSharedPlaylist,
      removeTrackFromSharedPlaylist,
      downloadTrack,
      removeDownload,
      importFiles,
      setSleepTimer,
      clearHistory,
      room: { mode: roomMode, code: roomCode, hostName: roomHostName, hostUserId: roomHostUserId, members: roomMembers, hostPlayback: roomHostPlayback, outOfSync: roomOutOfSync, queue: roomQueue, votes: roomVotes },
      createRoom,
      joinRoom,
      leaveRoom,
      resyncRoom,
      addToRoomQueue,
      voteRoomTrack,
    }),
    [
      liked, likedIds, playlists, history, playCounts, artistPlays, listenedSeconds,       downloads, downloadQueue, pauseDownload, resumeDownload, cancelDownload, retryDownload, localTracks,

      settings, palette, network, audioTier, queue, index, currentTrack, contextLabel, view, navStack.length, queueOpen,
      nowPlayingOpen, eqOpen, sleepEndsAt, sleepMode, toasts, bgPermission, bgAskOpen, requestBackgroundPermission, dismissBackgroundPermission, openBackgroundSettings, cloudBusy, cloudError, lastSync, syncCode,       backupToCloud, restoreFromCloud, exportLibraryFile, replaceLibrary, mergeLibrary, linkSyncCode, syncNow,       account, userId, displayName, guestName, setDisplayName, xp, signInWithGoogle, signOutAccount, switchGoogleAccount, navigate, goBack, toast, playTracks, importSharedQueue, playback, retryPlayback,
      playTrackNow, toggle, next, prev, addToQueue, playNext, removeFromQueue, clearQueue, clearUpcoming, autoExtend,
      startRadio, stopRadio, radioSeed,
      follows, toggleFollow, isFollowing, playLog, lyricsOffsetFor, setLyricsOffset, reorderQueue, moveInQueue,
      updateSettings, toggleLike, isLiked, createPlaylist, deletePlaylist, renamePlaylist,
      addTrackToPlaylist, removeTrackFromPlaylist, freezePlaylist, makePlaylistCollaborative, stopSharingPlaylist, joinSharedPlaylist, addTrackToSharedPlaylist, removeTrackFromSharedPlaylist, downloadTrack, removeDownload, importFiles,
      setSleepTimer, clearHistory,
      roomMode, roomCode, roomHostName, roomHostUserId, roomMembers, roomHostPlayback, roomOutOfSync,
      createRoom, joinRoom, leaveRoom, resyncRoom, addToRoomQueue, voteRoomTrack,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
