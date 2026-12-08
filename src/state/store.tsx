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
import type { Playlist, Quality, RepeatMode, Settings, Track, ViewState } from "../types";
import { extractPalette, shuffleArray, uid } from "../lib/utils";
import { deleteDownload, listDownloads, saveDownload } from "../lib/db";
import { useNetwork, type NetworkState } from "../lib/network";
import { setArtworkSize } from "../lib/api";
import { setScrobbleConfig, nowPlaying as scrobbleNowPlaying, scrobble as scrobbleTrack } from "../lib/scrobble";
import { youTubeConfigured, searchYouTube } from "../lib/youtube";
import {
  adoptSyncCode,
  cloudConfigured,
  getLibrary,
  getSyncCode,
  putLibrary,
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
  qualityWifi: "high",
  qualityMobile: "balanced",
  crossfade: 0,
  gapless: true,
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
};

interface Persisted {
  liked: Track[];
  playlists: Playlist[];
  history: Track[];
  playCounts: Record<string, number>;
  artistPlays: Record<string, number>;
  listenedSeconds: number;
  settings: Settings;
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
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<Persisted>;
    return {
      liked: parsed.liked ?? [],
      playlists: parsed.playlists ?? [],
      history: parsed.history ?? [],
      playCounts: parsed.playCounts ?? {},
      artistPlays: parsed.artistPlays ?? {},
      listenedSeconds: parsed.listenedSeconds ?? 0,
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
    };
  } catch {
    return fallback;
  }
}

const restored = readPersisted();

export interface Toast {
  id: string;
  message: string;
}

export interface DownloadEntry {
  url: string;
  track: Track;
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
  miniPlayerHidden: boolean;
  eqOpen: boolean;
  sleepEndsAt: number | null;
  sleepMode: "minutes" | "track";
  toasts: Toast[];
  navigate: (view: ViewState) => void;
  goBack: () => void;
  setQueueOpen: (open: boolean) => void;
  setNowPlayingOpen: (open: boolean) => void;
  setMiniPlayerHidden: (hidden: boolean) => void;
  setEqOpen: (open: boolean) => void;
  toast: (message: string) => void;
  playTracks: (tracks: Track[], startIndex?: number, label?: string) => void;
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
  moveInQueue: (index: number, direction: -1 | 1) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  toggleLike: (track: Track) => void;
  isLiked: (track: Track) => boolean;
  createPlaylist: (name: string, tracks?: Track[]) => Playlist;
  deletePlaylist: (id: string) => void;
  renamePlaylist: (id: string, name: string) => void;
  addTrackToPlaylist: (playlistId: string, track: Track) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  downloadTrack: (track: Track) => Promise<void>;
  removeDownload: (trackId: string) => Promise<void>;
  importFiles: (files: FileList | File[]) => void;
  setSleepTimer: (minutes: number | null, mode?: "minutes" | "track") => void;
  clearHistory: () => void;
  cloud: CloudState;
  backupToCloud: () => Promise<void>;
  restoreFromCloud: () => Promise<void>;
  linkSyncCode: (code: string) => boolean;
  authConfigured: boolean;
  account: AuthUser | null;
  signInWithGoogle: () => Promise<void>;
  signOutAccount: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

function nextIndexFor(queue: Track[], index: number, repeat: RepeatMode): number {
  if (!queue.length) return -1;
  if (index + 1 < queue.length) return index + 1;
  return repeat === "all" ? 0 : -1;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}

export function usePlayback(): EngineSnapshot {
  return useSyncExternalStore(subscribePlayback, getPlaybackSnapshot, getPlaybackSnapshot);
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [liked, setLiked] = useState<Track[]>(restored.liked);
  const [playlists, setPlaylists] = useState<Playlist[]>(restored.playlists);
  const [history, setHistory] = useState<Track[]>(restored.history);
  const [playCounts, setPlayCounts] = useState<Record<string, number>>(restored.playCounts);
  const [artistPlays, setArtistPlays] = useState<Record<string, number>>(restored.artistPlays);
  const [listenedSeconds, setListenedSeconds] = useState(restored.listenedSeconds);
  const [settings, setSettings] = useState<Settings>(restored.settings);
  const [downloads, setDownloads] = useState<Record<string, DownloadEntry>>({});
  const [localTracks, setLocalTracks] = useState<Track[]>([]);
  const [queue, setQueue] = useState<Track[]>([]);
  const [index, setIndex] = useState(0);
  const [contextLabel, setContextLabel] = useState("");
  const [navStack, setNavStack] = useState<ViewState[]>([{ type: "home" }]);
  const [queueOpen, setQueueOpen] = useState(false);
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [miniPlayerHidden, setMiniPlayerHidden] = useState(false);
  const [eqOpen, setEqOpen] = useState(false);
  const [sleepEndsAt, setSleepEndsAt] = useState<number | null>(null);
  const [sleepAfterTrack, setSleepAfterTrack] = useState(false);
  const [sleepMode, setSleepMode] = useState<"minutes" | "track">("minutes");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [palette, setPalette] = useState({ accent: "#1ed760", secondary: "#2ee6c5" });
  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [syncCode, setSyncCode] = useState(getSyncCode);
  const [lastSync, setLastSync] = useState<number | null>(readLastSync);
  const [account, setAccount] = useState<AuthUser | null>(() => readSession()?.user ?? null);
  const backendRef = useRef<"engine" | "youtube">("engine");

  const unshuffled = useRef<Track[] | null>(null);
  const sleepArmedIndex = useRef(-1);
  const trackStartRef = useRef<number>(Date.now());
  const stateRef = useRef({ queue, index, settings, downloads });
  stateRef.current = { queue, index, settings, downloads };

  const currentTrack = queue[index] ?? null;
  const view = navStack[navStack.length - 1];

  const network = useNetwork();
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
    setArtistPlays((p) => ({ ...p, [track.artist]: (p[track.artist] ?? 0) + 1 }));
    setHistory((h) => [track, ...h.filter((t) => t.id !== track.id)].slice(0, 60));
  }, []);

  const withOffline = useCallback((track: Track): Track => {
    const dl = stateRef.current.downloads[track.id];
    return dl ? { ...track, src: dl.url } : track;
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
      engine.armNext(nxt ? withOffline(nxt) : null);
    },
    [withOffline]
  );

  const playResolved = useCallback(
    async (track: Track) => {
      let t = withOffline(track);
      // Resolve a full-length YouTube video for fallback when configured.
      if (!t.youtubeId && youTubeConfigured()) {
        try {
          const res = await searchYouTube(`${t.title} ${t.artist}`, 1);
          if (res[0]?.id) t = { ...t, youtubeId: res[0].id };
        } catch {
          /* ignore */
        }
      }
      backendRef.current = t.youtubeId ? "youtube" : "engine";
      void engine.play(t);
    },
    [withOffline]
  );

  const startAt = useCallback(
    (q: Track[], i: number, label?: string) => {
      if (!q.length || i < 0 || i >= q.length) return;
      const working = [...q];
      working[i] = withOffline(q[i]);
      setQueue(working);
      setIndex(i);
      if (label !== undefined) setContextLabel(label);
      recordPlay(working[i]);
      void playResolved(working[i]);
      trackStartRef.current = Date.now();
      void scrobbleNowPlaying({ title: working[i].title, artist: working[i].artist, album: working[i].album, duration: working[i].duration });
      armFrom(working, i, stateRef.current.settings.repeat);
      setMiniPlayerHidden(false);
    },
    [armFrom, recordPlay, withOffline]
  );

  const playTracks = useCallback(
    (tracks: Track[], startIndex = 0, label = "") => {
      if (!tracks.length) return;
      unshuffled.current = null;
      const mapped = tracks.map(withOffline);
      const i = Math.min(Math.max(0, startIndex), mapped.length - 1);
      setQueue(mapped);
      setIndex(i);
      setContextLabel(label);
      recordPlay(mapped[i]);
      void playResolved(mapped[i]);
      trackStartRef.current = Date.now();
      void scrobbleNowPlaying({ title: mapped[i].title, artist: mapped[i].artist, album: mapped[i].album, duration: mapped[i].duration });
      armFrom(mapped, i, stateRef.current.settings.repeat);
      setMiniPlayerHidden(false);
    },
    [armFrom, recordPlay, withOffline]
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
    const { queue: q, index: i, settings: s } = stateRef.current;
    if (!q.length) return;
    const ni = nextIndexFor(q, i, s.repeat);
    if (ni === -1) {
      engine.pause();
      return;
    }
    startAt(q, ni);
  }, [startAt]);

  const prev = useCallback(() => {
    const { queue: q, index: i, settings: s } = stateRef.current;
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

  useEffect(() => {
    engine.onAdvance = () => {
      const { queue: q, index: i } = stateRef.current;
      const cur = q[i];
      if (cur) void scrobbleTrack({ title: cur.title, artist: cur.artist, album: cur.album, duration: cur.duration }, trackStartRef.current);
      const { settings: s } = stateRef.current;
      const ni = nextIndexFor(q, i, s.repeat);
      if (ni === -1) {
        engine.pause();
        return;
      }
      setIndex(ni);
      recordPlay(q[ni]);
      trackStartRef.current = Date.now();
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
        return;
      }
      if (cur) void scrobbleTrack({ title: cur.title, artist: cur.artist, album: cur.album, duration: cur.duration }, trackStartRef.current);
      const ni = nextIndexFor(q, i, s.repeat);
      if (ni === -1) {
        engine.pause();
        return;
      }
      startAt(q, ni);
    };
    engine.onError = (message) => toast(message);
  }, [armFrom, recordPlay, startAt, toast]);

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
  }, []);

  const moveInQueue = useCallback((at: number, direction: -1 | 1) => {
    setQueue((q) => {
      const to = at + direction;
      if (to < 0 || to >= q.length) return q;
      const copy = [...q];
      [copy[at], copy[to]] = [copy[to], copy[at]];
      if (stateRef.current.index === at) setIndex(to);
      else if (stateRef.current.index === to) setIndex(at);
      return copy;
    });
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => ({ ...s, ...patch }));
  }, []);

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
        return [track, ...list];
      });
    },
    [toast]
  );

  const isLiked = useCallback((track: Track) => likedIds.has(track.id), [likedIds]);

  const createPlaylist = useCallback(
    (name: string, tracks: Track[] = []) => {
      const pl: Playlist = {
        id: uid("pl"),
        name: name.trim() || "New Playlist",
        description: "",
        tracks,
        createdAt: Date.now(),
        cover: tracks[0]?.artwork,
      };
      setPlaylists((p) => [pl, ...p]);
      toast(`Created playlist “${pl.name}”`);
      return pl;
    },
    [toast]
  );

  const deletePlaylist = useCallback((id: string) => {
    setPlaylists((p) => p.filter((pl) => pl.id !== id));
  }, []);

  const renamePlaylist = useCallback((id: string, name: string) => {
    setPlaylists((p) => p.map((pl) => (pl.id === id ? { ...pl, name: name.trim() || pl.name } : pl)));
  }, []);

  const addTrackToPlaylist = useCallback(
    (playlistId: string, track: Track) => {
      setPlaylists((p) =>
        p.map((pl) => {
          if (pl.id !== playlistId) return pl;
          if (pl.tracks.some((t) => t.id === track.id)) return pl;
          return { ...pl, tracks: [...pl.tracks, track], cover: pl.cover ?? track.artwork };
        })
      );
      const name = playlists.find((p) => p.id === playlistId)?.name ?? "playlist";
      toast(`Added to “${name}”`);
    },
    [playlists, toast]
  );

  const removeTrackFromPlaylist = useCallback((playlistId: string, trackId: string) => {
    setPlaylists((p) =>
      p.map((pl) => (pl.id === playlistId ? { ...pl, tracks: pl.tracks.filter((t) => t.id !== trackId) } : pl))
    );
  }, []);

  const downloadTrack = useCallback(
    async (track: Track) => {
      if (stateRef.current.downloads[track.id]) {
        toast("Already saved offline");
        return;
      }
      toast(`Saving “${track.title}” offline…`);
      try {
        const record = await saveDownload(track);
        const url = URL.createObjectURL(record.blob);
        setDownloads((d) => ({ ...d, [track.id]: { url, track } }));
        toast(`Saved offline — ${(record.blob.size / 1048576).toFixed(1)} MB`);
      } catch {
        toast("Download failed — the source blocked the request");
      }
    },
    [toast]
  );

  const removeDownload = useCallback(
    async (trackId: string) => {
      const entry = stateRef.current.downloads[trackId];
      if (entry) URL.revokeObjectURL(entry.url);
      setDownloads((d) => {
        const copy = { ...d };
        delete copy[trackId];
        return copy;
      });
      await deleteDownload(trackId);
      toast("Removed offline copy");
    },
    [toast]
  );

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
    toast("Listening history cleared");
  }, [toast]);

  useEffect(() => {
    if (!sleepEndsAt) return;
    const id = window.setInterval(() => {
      if (Date.now() >= sleepEndsAt) {
        engine.pause();
        setSleepEndsAt(null);
        toast("Sleep timer finished — playback paused");
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [sleepEndsAt, toast]);

  useEffect(() => {
    if (sleepAfterTrack && index !== sleepArmedIndex.current) {
      engine.pause();
      setSleepAfterTrack(false);
      toast("Sleep timer — stopped after track");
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
        for (const r of records) map[r.id] = { url: URL.createObjectURL(r.blob), track: r.track };
        setDownloads(map);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // persist library
  useEffect(() => {
    const payload: Persisted = { liked, playlists, history, playCounts, artistPlays, listenedSeconds, settings };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      /* storage full */
    }
  }, [liked, playlists, history, playCounts, artistPlays, listenedSeconds, settings]);

  // theme: dark / light / follow the system
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const apply = () => {
      const resolved = settings.theme === "system" ? (media.matches ? "light" : "dark") : settings.theme;
      document.documentElement.dataset.theme = resolved;
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", resolved === "light" ? "#f6f4fc" : "#06050d");
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [settings.theme]);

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
        if ("mediaSession" in navigator) navigator.mediaSession.playbackState = playing ? "playing" : "paused";
      }
    });
    const timer = window.setInterval(() => {
      const playingNow = engine.getSnapshot().playing;
      if (playingNow) setListenedSeconds((s) => s + 5);
    }, 5000);
    return () => {
      unsub();
      window.clearInterval(timer);
    };
  }, []);

  // lock-screen / hardware media controls
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const t = currentTrack;
    if (t) {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: t.title,
        artist: t.artist,
        album: t.album,
        artwork: t.artwork
          ? [
              { src: t.artwork, sizes: "300x300", type: "image/jpeg" },
              { src: t.artwork, sizes: "600x600", type: "image/jpeg" },
            ]
          : [],
      });
    }
    try {
      navigator.mediaSession.setActionHandler("play", () => {
        engine.playCurrent();
      });
      navigator.mediaSession.setActionHandler("pause", () => {
        engine.pause();
      });
      navigator.mediaSession.setActionHandler("nexttrack", () => next());
      navigator.mediaSession.setActionHandler("previoustrack", () => prev());
      navigator.mediaSession.setActionHandler("seekto", (d) => {
        if (d.seekTime != null) {
          engine.seek(d.seekTime);
        }
      });
      navigator.mediaSession.setActionHandler("seekbackward", (d) => engine.nudge(-(d.seekOffset ?? 10)));
      navigator.mediaSession.setActionHandler("seekforward", (d) => engine.nudge(d.seekOffset ?? 10));
    } catch {
      /* unsupported action */
    }
  }, [currentTrack?.id, next, prev]);

  // dynamic artwork-driven theming
  useEffect(() => {
    const root = document.documentElement;
    if (!settings.dynamicTheme || !currentTrack?.artwork) {
      root.style.setProperty("--accent", "#1ed760");
      root.style.setProperty("--accent-2", "#2ee6c5");
      setPalette({ accent: "#1ed760", secondary: "#2ee6c5" });
      return;
    }
    let cancelled = false;
    extractPalette(currentTrack.artwork).then((p) => {
      if (cancelled) return;
      root.style.setProperty("--accent", p.accent);
      root.style.setProperty("--accent-2", p.secondary);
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
        playlists,
        history,
        playCounts,
        artistPlays,
        listenedSeconds,
        settings,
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
  }, [artistPlays, cloudBusy, history, liked, listenedSeconds, playCounts, playlists, settings, toast]);

  const restoreFromCloud = useCallback(async () => {
    if (!cloudConfigured || cloudBusy) return;
    setCloudBusy(true);
    setCloudError(null);
    try {
      const data = await getLibrary((await ensureAccessToken()) ?? undefined);
      if (!data) {
        toast("No cloud backup found yet");
        return;
      }
      setLiked(data.liked);
      setPlaylists(data.playlists);
      setHistory(data.history);
      setPlayCounts(data.playCounts);
      setArtistPlays(data.artistPlays);
      setListenedSeconds(data.listenedSeconds);
      if (data.settings) setSettings({ ...DEFAULT_SETTINGS, ...data.settings });
      const stamp = Date.now();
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
    toast("Signed out of Google");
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
       miniPlayerHidden,
       eqOpen,
      sleepEndsAt,
      sleepMode,
      toasts,
      cloud: { configured: cloudConfigured, syncCode, lastSync, busy: cloudBusy, error: cloudError },
      backupToCloud,
      restoreFromCloud,
      linkSyncCode,
      authConfigured,
      account,
      signInWithGoogle,
      signOutAccount,
      navigate,
      goBack,
      setQueueOpen,
             setNowPlayingOpen,
       setMiniPlayerHidden,
       setEqOpen,
      toast,
      playTracks,
      playTrackNow,
      toggle,
      next,
      prev,
      seek: (s: number) => {
        engine.seek(s);
      },
      nudge: (d: number) => {
        engine.nudge(d);
      },
      addToQueue,
      playNext,
      removeFromQueue,
      clearQueue,
      moveInQueue,
      updateSettings,
      toggleLike,
      isLiked,
      createPlaylist,
      deletePlaylist,
      renamePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      downloadTrack,
      removeDownload,
      importFiles,
      setSleepTimer,
      clearHistory,
    }),
    [
      liked, likedIds, playlists, history, playCounts, artistPlays, listenedSeconds, downloads, localTracks,
      settings, palette, network, audioTier, queue, index, currentTrack, contextLabel, view, navStack.length, queueOpen,
      nowPlayingOpen, eqOpen, sleepEndsAt, sleepMode, toasts, cloudBusy, cloudError, lastSync, syncCode, backupToCloud, restoreFromCloud, linkSyncCode, account, signInWithGoogle, signOutAccount, navigate, goBack, toast, playTracks,
      playTrackNow, toggle, next, prev, addToQueue, playNext, removeFromQueue, clearQueue, moveInQueue,
      updateSettings, toggleLike, isLiked, createPlaylist, deletePlaylist, renamePlaylist,
      addTrackToPlaylist, removeTrackFromPlaylist, downloadTrack, removeDownload, importFiles,
      setSleepTimer, clearHistory,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
