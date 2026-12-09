/**
 * Google Cast output for ChaosBit.
 *
 * Uses the Cast Web Sender SDK with the Default Media Receiver: the receiver
 * plays the same stream URL the device would play, so a cast track starts from
 * the position it already had. Nothing is faked — if the SDK is missing, or the
 * stream is a local blob the receiver cannot fetch, the caller is told why.
 */
import type { Track } from "../types";

const SDK_URL = "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";
const RECEIVER_APP_ID = "CC1AD845"; // Default Media Receiver

type AnyRecord = Record<string, any>;

interface CastFramework {
  CastContext: AnyRecord;
  RemotePlayer: AnyRecord;
  RemotePlayerController: AnyRecord;
  chrome: AnyRecord;
}

let framework: CastFramework | null = null;
let loading: Promise<boolean> | null = null;
let controller: AnyRecord | null = null;
let lastPosition = 0;

export interface CastState {
  supported: boolean;
  /** Name of the connected receiver, or null. */
  deviceName: string | null;
  connected: boolean;
  /** Player state reported by the receiver: playing, paused, buffering… */
  playerState: string | null;
  /** Where the receiver is, in seconds. */
  time: number;
}

function castRoot(): AnyRecord | null {
  return (window as unknown as { cast?: AnyRecord }).cast ?? null;
}

/**
 * Loads the Cast framework. Resolves true when the sender SDK is usable on this
 * device (Chrome/Edge desktop and Android Chrome; not the Android WebView app,
 * where the SDK refuses to run).
 */
export async function loadCastSdk(): Promise<boolean> {
  if (framework) return true;
  if (loading) return loading;
  loading = new Promise<boolean>((resolve) => {
    const root = castRoot();
    if (root?.framework) {
      framework = root.framework as CastFramework;
      resolve(true);
      return;
    }
    const finish = () => {
      const ready = castRoot();
      if (ready?.framework) {
        framework = ready.framework as CastFramework;
        resolve(true);
      } else {
        resolve(false);
      }
    };
    (window as unknown as { __onGCastApiAvailable?: (ok: boolean) => void }).__onGCastApiAvailable = (ok: boolean) => {
      if (ok) finish();
      else resolve(false);
    };
    const script = document.createElement("script");
    script.src = SDK_URL;
    script.async = true;
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
    window.setTimeout(() => resolve(Boolean(castRoot()?.framework)), 4000);
  });
  return loading;
}

function context(): AnyRecord | null {
  const fw = framework;
  if (!fw) return null;
  try {
    return fw.CastContext.getInstance();
  } catch {
    return null;
  }
}

function session(): AnyRecord | null {
  try {
    return context()?.getCurrentSession() ?? null;
  } catch {
    return null;
  }
}

export function currentCastState(): CastState {
  const fw = framework;
  const s = session();
  const receiver = s?.getCastDevice?.();
  let playerState: string | null = null;
  let time = lastPosition;
  try {
    const media = s?.getMediaSession?.();
    if (media) {
      playerState = String(media.playerState ?? "");
      if (typeof media.currentTime === "number") {
        time = media.currentTime;
        lastPosition = time;
      }
    }
  } catch {
    /* receiver not ready */
  }
  return {
    supported: Boolean(fw),
    connected: Boolean(s),
    deviceName: receiver?.friendlyName ?? null,
    playerState,
    time,
    ...(fw && controller ? {} : {}),
  };
}

/** Opens the Cast device picker for the Default Media Receiver. */
export async function requestCastSession(): Promise<boolean> {
  const ok = await loadCastSdk();
  if (!ok) return false;
  const ctx = context();
  if (!ctx) return false;
  try {
    ctx.setOptions({
      receiverApplicationId: RECEIVER_APP_ID,
      autoJoinPolicy: framework!.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED,
    });
    await ctx.requestSession();
    try {
      const PlayerCtor = framework!.RemotePlayer as unknown as new () => AnyRecord;
      const ControllerCtor = framework!.RemotePlayerController as unknown as new (p: AnyRecord) => AnyRecord;
      const player = new PlayerCtor();
      controller = new ControllerCtor(player);
    } catch {
      controller = null;
    }
    return Boolean(session());
  } catch {
    return false;
  }
}

export async function endCastSession(): Promise<number> {
  const s = session();
  const position = currentCastState().time;
  try {
    await s?.endSession?.(true);
  } catch {
    /* already gone */
  }
  return position;
}

/** Why this track cannot be sent to a receiver, or null when it can. */
export function castBlockReason(track: Track | null): string | null {
  if (!track) return "Nothing is playing";
  const src = track.src ?? "";
  if (!src) return "This track has no stream";
  if (src.startsWith("blob:") || src.startsWith("data:")) {
    return "Saved on this device — a Cast speaker cannot read local files";
  }
  if (src.startsWith("file:")) return "Local file — a Cast speaker cannot read it";
  if (!/^https?:/i.test(src)) return "This stream is not castable";
  if (track.youtubeId) return "This song plays through YouTube, which a Cast speaker cannot open";
  return null;
}

/**
 * Loads the current track on the connected receiver at the given position.
 * Throws with a readable message when the receiver rejects it.
 */
export async function castTrack(track: Track, position: number, playing: boolean): Promise<void> {
  const s = session();
  const fw = framework;
  if (!s || !fw) throw new Error("No Cast device is connected");
  const reason = castBlockReason(track);
  if (reason) throw new Error(reason);

  const { chrome } = fw;
  const mediaInfo = new chrome.cast.media.MediaInfo(track.src, "audio/mp4");
  const metadata = new chrome.cast.media.GenericMediaMetadata();
  metadata.title = track.title;
  metadata.artist = track.artist;
  metadata.albumName = track.album;
  if (track.artwork) metadata.images = [new chrome.cast.Image(track.artwork)];
  mediaInfo.metadata = metadata;

  const request = new chrome.cast.media.LoadRequest(mediaInfo);
  request.autoplay = playing;
  request.currentTime = Math.max(0, position);
  try {
    await s.loadMedia(request);
    lastPosition = position;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Cast rejected this stream (${message})`);
  }
}

export async function pauseCast(): Promise<void> {
  try {
    await session()?.getMediaSession?.()?.pause?.(null);
  } catch {
    /* ignore */
  }
}

export async function playCast(): Promise<void> {
  try {
    await session()?.getMediaSession?.()?.play?.(null);
  } catch {
    /* ignore */
  }
}
