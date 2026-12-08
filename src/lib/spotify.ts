export interface SpotifyUser {
  id: string;
  display_name: string;
  email?: string;
  images?: { url: string }[];
}

export interface SpotifyPlaylist {
  id: string;
  name: string;
  description?: string;
  images?: { url: string }[];
  tracks?: { total: number };
  external_urls?: { spotify?: string };
}

export interface SpotifyTrack {
  id: string;
  name: string;
  artists: { name: string }[];
  album: { name: string; images?: { url: string }[] };
  duration_ms: number;
  preview_url?: string | null;
  external_urls?: { spotify?: string };
}

const CLIENT_ID_KEY = "chaosbit:spotify:clientid";
const SESSION_KEY = "chaosbit:spotify:session";

function clientId(): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  return (env.VITE_SPOTIFY_CLIENT_ID ?? localStorage.getItem(CLIENT_ID_KEY) ?? "").trim();
}

export function setSpotifyClientId(id: string) {
  localStorage.setItem(CLIENT_ID_KEY, id.trim());
}

export function spotifyConfigured(): boolean {
  return clientId().length > 0;
}

export interface SpotifySession {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
}

export function readSpotifySession(): SpotifySession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as SpotifySession;
    return s?.accessToken ? s : null;
  } catch {
    return null;
  }
}

function saveSession(s: SpotifySession) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(s));
}

export function clearSpotifySession() {
  localStorage.removeItem(SESSION_KEY);
}

function randomString(length = 64): string {
  const a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
  const b = new Uint8Array(length);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => a[x % a.length]).join("");
}

async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function redirectUri(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

export async function startSpotifySignIn(): Promise<void> {
  const id = clientId();
  if (!id) throw new Error("Spotify client ID not configured (VITE_SPOTIFY_CLIENT_ID).");
  const verifier = randomString();
  sessionStorage.setItem("chaosbit:spotify:verifier", verifier);
  const challenge = await challengeFor(verifier);
  const scopes = [
    "user-read-private",
    "user-read-email",
    "playlist-read-private",
    "playlist-read-collaborative",
    "user-library-read",
  ].join(" ");
  const url = new URL("https://accounts.spotify.com/authorize");
  url.searchParams.set("client_id", id);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("redirect_uri", redirectUri());
  url.searchParams.set("scope", scopes);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("code_challenge", challenge);
  window.location.assign(url.toString());
}

export async function completeSpotifySignIn(): Promise<SpotifySession | { error: string } | null> {
  const params = new URLSearchParams(window.location.search);
  const failure = params.get("error");
  if (failure) {
    stripAuthParams();
    return { error: failure };
  }
  const code = params.get("code");
  if (!code) return null;
  const verifier = sessionStorage.getItem("chaosbit:spotify:verifier");
  if (!verifier) {
    stripAuthParams();
    return { error: "Sign-in link expired — start again" };
  }
  const id = clientId();
  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri(),
    client_id: id,
    code_verifier: verifier,
  });
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  stripAuthParams();
  sessionStorage.removeItem("chaosbit:spotify:verifier");
  if (!res.ok || !data.access_token) {
    return { error: data.error_description ?? data.error ?? `Sign-in failed (${res.status})` };
  }
  const session: SpotifySession = {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
  };
  saveSession(session);
  return session;
}

function stripAuthParams() {
  const url = new URL(window.location.href);
  url.searchParams.delete("code");
  url.searchParams.delete("error");
  url.searchParams.delete("error_description");
  url.searchParams.delete("state");
  window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
}

async function ensureToken(): Promise<string | null> {
  const s = readSpotifySession();
  if (!s) return null;
  if (s.expiresAt - Date.now() > 60_000) return s.accessToken;
  if (!s.refreshToken) return null;
  const id = clientId();
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: s.refreshToken,
    client_id: id,
  });
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number };
  if (!res.ok || !data.access_token) {
    clearSpotifySession();
    return null;
  }
  const next: SpotifySession = { ...s, accessToken: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 };
  saveSession(next);
  return next.accessToken;
}

async function api<T>(path: string): Promise<T> {
  const token = await ensureToken();
  if (!token) throw new Error("Not signed in to Spotify");
  const res = await fetch(`https://api.spotify.com/v1${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Spotify API error (${res.status})`);
  return (await res.json()) as T;
}

export async function getSpotifyProfile(): Promise<SpotifyUser> {
  return api<SpotifyUser>("/me");
}

export async function getSpotifyPlaylists(limit = 50): Promise<SpotifyPlaylist[]> {
  const data = await api<{ items: SpotifyPlaylist[] }>(`/me/playlists?limit=${limit}`);
  return data.items ?? [];
}

export async function getSpotifyLikedSongs(limit = 50): Promise<SpotifyTrack[]> {
  const data = await api<{ items: { track: SpotifyTrack }[] }>(`/me/tracks?limit=${limit}`);
  return (data.items ?? []).map((i) => i.track);
}

export async function searchSpotifyTracks(q: string, limit = 20): Promise<SpotifyTrack[]> {
  const data = await api<{ tracks: { items: SpotifyTrack[] } }>(`/search?type=track&q=${encodeURIComponent(q)}&limit=${limit}`);
  return data.tracks?.items ?? [];
}