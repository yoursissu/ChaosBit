import { cloudConfigured, supabaseKey, supabaseUrl } from "./cloud";
import { Capacitor } from "@capacitor/core";
import { Browser } from "@capacitor/browser";

/**
 * Google sign-in through Supabase Auth (OAuth 2.0 + PKCE, no client library).
 *
 * Requires the Google provider to be enabled in the Supabase dashboard
 * (Authentication → Providers → Google) with a Google Cloud OAuth client.
 * Until then the authorize endpoint answers "provider is not enabled" and the
 * app surfaces that message instead of pretending to sign in.
 */

export const authConfigured = cloudConfigured;

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatar: string | null;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: AuthUser;
}

const SESSION_KEY = "chaosbit:auth:v1";
const VERIFIER_KEY = "chaosbit:auth-verifier";

function randomString(length = 48): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

function base64Url(bytes: Uint8Array): string {
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function challengeFor(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  user?: {
    id?: string;
    email?: string;
    user_metadata?: { full_name?: string; name?: string; avatar_url?: string; picture?: string };
  };
  msg?: string;
  error_description?: string;
}

function toSession(body: TokenResponse): Session | null {
  if (!body.access_token || !body.refresh_token || !body.user?.id) return null;
  const meta = body.user.user_metadata ?? {};
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token,
    expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000,
    user: {
      id: body.user.id,
      email: body.user.email ?? "",
      name: meta.full_name ?? meta.name ?? body.user.email ?? "Google account",
      avatar: meta.avatar_url ?? meta.picture ?? null,
    },
  };
}

export function readSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session;
    return parsed?.accessToken && parsed?.user?.id ? parsed : null;
  } catch {
    return null;
  }
}

function saveSession(session: Session): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(VERIFIER_KEY);
}

function stripAuthParams(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has("code") && !url.searchParams.has("error")) return;
  url.searchParams.delete("code");
  url.searchParams.delete("error");
  url.searchParams.delete("error_description");
  url.searchParams.delete("state");
  window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
}

/** Where Supabase should send the browser back. Must be allow-listed in the project. */
export function redirectUrl(): string {
  if (Capacitor.isNativePlatform()) {
    // Deep-link callback handled by the native app (see AndroidManifest intent filter).
    return "chaosbit://auth/callback";
  }
  return `${window.location.origin}${window.location.pathname}`;
}

/**
 * Asks Supabase whether the Google provider is configured, so the app can keep
 * the user on its own screen instead of redirecting them to a JSON error page.
 */
async function googleProviderReady(): Promise<{ ready: boolean; message?: string }> {
  try {
    const url = new URL(`${supabaseUrl}/auth/v1/authorize`);
    url.searchParams.set("provider", "google");
    url.searchParams.set("redirect_to", redirectUrl());
    const res = await fetch(url.toString(), { headers: { apikey: supabaseKey }, redirect: "manual" });
    if (res.type === "opaqueredirect" || res.status === 0 || (res.status >= 300 && res.status < 400)) {
      return { ready: true };
    }
    const body = (await res.json().catch(() => ({}))) as { msg?: string; error_description?: string };
    return { ready: false, message: body.msg ?? body.error_description ?? `Sign-in unavailable (${res.status})` };
  } catch {
    // A redirect the browser refuses to expose still means the provider accepted.
    return { ready: true };
  }
}

/**
 * Redirects the browser to Google's consent screen via Supabase.
 *
 * `selectAccount` adds `prompt=select_account`, which Supabase forwards to
 * Google, so the account chooser always appears instead of silently signing
 * the previous account back in.
 */
export async function signInWithGoogle(options?: { selectAccount?: boolean }): Promise<void> {
  if (!authConfigured) throw new Error("Supabase is not configured");
  const provider = await googleProviderReady();
  if (!provider.ready) throw new Error(`Google sign-in: ${provider.message ?? "provider not enabled"}`);
  const verifier = randomString();
  localStorage.setItem(VERIFIER_KEY, verifier);
  const url = new URL(`${supabaseUrl}/auth/v1/authorize`);
  url.searchParams.set("provider", "google");
  url.searchParams.set("redirect_to", redirectUrl());
  if (options?.selectAccount) url.searchParams.set("prompt", "select_account");
  url.searchParams.set("code_challenge", await challengeFor(verifier));
  url.searchParams.set("code_challenge_method", "s256");
  const authUrl = url.toString();
  if (Capacitor.isNativePlatform()) {
    await Browser.open({ url: authUrl });
  } else {
    window.location.assign(authUrl);
  }
}

/**
 * Finishes a sign-in if the URL carries an OAuth result.
 * Returns null when there is nothing to do.
 */
export async function completeSignIn(url?: string): Promise<Session | { error: string } | null> {
  const source = url ?? window.location.href;
  let parsed: URL;
  try {
    parsed = new URL(source);
  } catch {
    return null;
  }
  const params = parsed.searchParams;
  const failure = params.get("error_description") ?? params.get("error_code") ?? params.get("error");
  if (failure) {
    if (!url) stripAuthParams();
    return { error: failure };
  }
  const code = params.get("code");
  if (!code) return null;
  const verifier = localStorage.getItem(VERIFIER_KEY);
  if (!verifier) {
    if (!url) stripAuthParams();
    return { error: "Sign-in link expired — start again" };
  }
  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=pkce`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: supabaseKey },
    body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
  });
  const body = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!url) stripAuthParams();
  if (!res.ok) {
    return { error: body.error_description ?? body.msg ?? `Sign-in failed (${res.status})` };
  }
  const session = toSession(body);
  if (!session) return { error: "Sign-in returned no usable session" };
  localStorage.removeItem(VERIFIER_KEY);
  saveSession(session);
  if (Capacitor.isNativePlatform()) {
    void Browser.close().catch(() => undefined);
  }
  return session;
}

/** Refreshes an expiring access token. Returns null when the session is gone. */
export async function refreshSession(session: Session): Promise<Session | null> {
  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: supabaseKey },
    body: JSON.stringify({ refresh_token: session.refreshToken }),
  });
  if (!res.ok) {
    clearSession();
    return null;
  }
  const body = (await res.json().catch(() => ({}))) as TokenResponse;
  const next = toSession({ ...body, user: body.user ?? { id: session.user.id, email: session.user.email } });
  if (!next) {
    clearSession();
    return null;
  }
  saveSession({ ...next, user: next.user.email ? next.user : session.user });
  return { ...next, user: next.user.email ? next.user : session.user };
}

/** A valid access token, refreshing it shortly before it expires. */
export async function ensureAccessToken(): Promise<string | null> {
  const session = readSession();
  if (!session) return null;
  if (session.expiresAt - Date.now() > 60_000) return session.accessToken;
  const refreshed = await refreshSession(session);
  return refreshed?.accessToken ?? null;
}

export async function signOut(): Promise<void> {
  const session = readSession();
  clearSession();
  if (!session) return;
  void fetch(`${supabaseUrl}/auth/v1/logout`, {
    method: "POST",
    headers: { apikey: supabaseKey, Authorization: `Bearer ${session.accessToken}` },
  }).catch(() => undefined);
}
