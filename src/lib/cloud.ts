import type { Playlist, Settings, Track } from "../types";

/**
 * Cloud sync against the "Chaos Music" Supabase project.
 *
 * The library is stored per sync code through two security-definer RPCs
 * (`library_put` / `library_get`). The table itself is not reachable with the
 * publishable key, so a client can only read a library if it already knows the
 * 32-character code that belongs to it.
 */

export interface CloudSession {
  queue: Track[];
  index: number;
  positionSeconds: number;
  savedAt: number;
}

export interface LibrarySnapshot {
  liked: Track[];
  playlists: Playlist[];
  history: Track[];
  playCounts: Record<string, number>;
  artistPlays: Record<string, number>;
  listenedSeconds: number;
  settings: Settings;
  /** Artist keys the listener follows. */
  follows?: string[];
  /** Optional cross-device playback session. */
  session?: CloudSession | null;
}

function stableTrack(t: any): Track | null {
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
  };
}

function sanitizeSession(raw: any): CloudSession | null {
  if (!raw || !Array.isArray(raw.queue)) return null;
  const queue = raw.queue
    .slice(0, 200)
    .map(stableTrack)
    .filter((t: Track | null): t is Track => t !== null);
  if (!queue.length) return null;
  const index = Math.min(Math.max(0, Number(raw.index) || 0), queue.length - 1);
  const positionSeconds = Number.isFinite(raw.positionSeconds)
    ? Number(raw.positionSeconds)
    : Number.isFinite(raw.time)
      ? Number(raw.time)
      : 0;
  const savedAt = Number.isFinite(raw.savedAt) ? Number(raw.savedAt) : 0;
  if (!savedAt) return null;
  return { queue, index, positionSeconds, savedAt };
}

interface CloudPayload extends LibrarySnapshot {
  meta: { version: number; device: string; savedAt: string };
}

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
const BASE = (env.VITE_SUPABASE_URL ?? "").replace(/\/+$/, "");
const KEY = env.VITE_SUPABASE_ANON_KEY ?? "";

export const cloudConfigured = Boolean(BASE && KEY);
export const supabaseUrl = BASE;
export const supabaseKey = KEY;

const CODE_KEY = "chaosbit:sync-code";
const SYNC_KEY = "chaosbit:last-sync";

function randomCode(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** This device's sync code, created on first use and kept in localStorage. */
export function getSyncCode(): string {
  try {
    const saved = localStorage.getItem(CODE_KEY);
    if (saved && /^[a-z0-9-]{24,64}$/i.test(saved)) return saved;
    const fresh = randomCode();
    localStorage.setItem(CODE_KEY, fresh);
    return fresh;
  } catch {
    return randomCode();
  }
}

/** Switch this device to another sync code. Returns null when the code is unusable. */
export function adoptSyncCode(input: string): string | null {
  const clean = input.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
  if (clean.length < 24 || clean.length > 64) return null;
  localStorage.setItem(CODE_KEY, clean);
  return clean;
}

export function readLastSync(): number | null {
  const raw = Number(localStorage.getItem(SYNC_KEY));
  return Number.isFinite(raw) && raw > 0 ? raw : null;
}

export function writeLastSync(at: number): void {
  localStorage.setItem(SYNC_KEY, String(at));
}

export function deviceLabel(): string {
  const ua = navigator.userAgent;
  const os = /Android/i.test(ua)
    ? "Android"
    : /iPhone|iPad|iPod/i.test(ua)
      ? "iOS"
      : /Mac OS X/i.test(ua)
        ? "macOS"
        : /Windows/i.test(ua)
          ? "Windows"
          : /Linux/i.test(ua)
            ? "Linux"
            : "Browser";
  const browser = /Firefox\//i.test(ua) ? "Firefox" : /Edg\//i.test(ua) ? "Edge" : /Chrome\//i.test(ua) ? "Chrome" : /Safari\//i.test(ua) ? "Safari" : "Web";
  return `${os} · ${browser}`;
}

type SyncRpc = "library_put" | "library_get" | "library_put_user" | "library_get_user";

async function rpc<T>(fn: SyncRpc, body: Record<string, unknown>, token?: string): Promise<T> {
  if (!BASE || !KEY) throw new Error("Cloud sync is not configured");
  const res = await fetch(`${BASE}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      apikey: KEY,
      Authorization: `Bearer ${token ?? KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const raw = await res.text();
    let message = `Supabase ${fn} failed (${res.status})`;
    try {
      const parsed = JSON.parse(raw) as { message?: string; hint?: string };
      if (parsed.message) message = parsed.hint ? `${parsed.message} — ${parsed.hint}` : parsed.message;
    } catch {
      if (raw) message = raw.slice(0, 200);
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

/**
 * Upload the current library. With an access token the library is attached to
 * the signed-in account, otherwise to this device's sync code.
 */
export async function putLibrary(snapshot: LibrarySnapshot, token?: string): Promise<string> {
  const payload: CloudPayload = {
    ...snapshot,
    session: sanitizeSession(snapshot.session),
    meta: { version: 1, device: deviceLabel(), savedAt: new Date().toISOString() },
  };
  const at = token
    ? await rpc<string | null>("library_put_user", { p_data: payload, p_label: deviceLabel() }, token)
    : await rpc<string | null>("library_put", {
        p_id: getSyncCode(),
        p_data: payload,
        p_label: deviceLabel(),
      });
  return at ?? new Date().toISOString();
}

export interface CloudLibraryResult {
  snapshot: LibrarySnapshot | null;
  savedAt: number | null;
}

/** Download the signed-in account's library, or this device's code-scoped one. */
export async function getLibrary(token?: string): Promise<CloudLibraryResult> {
  const data = token
    ? await rpc<CloudPayload | null>("library_get_user", {}, token)
    : await rpc<CloudPayload | null>("library_get", { p_id: getSyncCode() });
  if (!data) return { snapshot: null, savedAt: null };
  const savedAt = data.meta?.savedAt ? Date.parse(data.meta.savedAt) : null;
  return {
    snapshot: {
      liked: data.liked ?? [],
      playlists: data.playlists ?? [],
      history: data.history ?? [],
      playCounts: data.playCounts ?? {},
      artistPlays: data.artistPlays ?? {},
      listenedSeconds: data.listenedSeconds ?? 0,
      settings: data.settings,
      follows: Array.isArray(data.follows) ? data.follows : [],
      session: sanitizeSession(data.session),
    },
    savedAt: Number.isFinite(savedAt as number) ? (savedAt as number) : null,
  };
}
