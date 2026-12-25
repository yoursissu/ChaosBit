import { logEvent } from "./appLog";

const OPT_IN_KEY = "chaosbit:push:optin:v1";
const MUTED_KEY = "chaosbit:push:muted:v1";
const VAPID_KEY = (import.meta as any).env?.VITE_VAPID_PUBLIC_KEY as string | undefined;

export function pushSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export function pushPermission(): NotificationPermission {
  if (!("Notification" in window)) return "denied";
  return Notification.permission;
}

export function pushOptIn(): boolean {
  try {
    return localStorage.getItem(OPT_IN_KEY) === "true";
  } catch {
    return false;
  }
}

export function setPushOptIn(value: boolean): void {
  try {
    localStorage.setItem(OPT_IN_KEY, value ? "true" : "false");
  } catch {
    /* ignore */
  }
}

export function mutedArtists(): string[] {
  try {
    const raw = localStorage.getItem(MUTED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function isMuted(artist: string): boolean {
  return mutedArtists().some((a) => a.toLowerCase() === artist.toLowerCase());
}

export function muteArtist(artist: string): void {
  const list = mutedArtists();
  if (!list.some((a) => a.toLowerCase() === artist.toLowerCase())) list.push(artist);
  try {
    localStorage.setItem(MUTED_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
  logEvent("General", `Muted push alerts for ${artist}`);
}

export function unmuteArtist(artist: string): void {
  const list = mutedArtists().filter((a) => a.toLowerCase() !== artist.toLowerCase());
  try {
    localStorage.setItem(MUTED_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
  logEvent("General", `Unmuted push alerts for ${artist}`);
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

export async function pushServerAvailable(): Promise<boolean> {
  const base = (import.meta as any).env?.VITE_SUPABASE_URL as string | undefined;
  if (!base) return false;
  try {
    const res = await fetch(`${base.replace(/\/+$/, "")}/functions/v1/release-alerts/health`, { method: "GET" });
    return res.ok;
  } catch {
    return false;
  }
}

export async function subscribePush(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  if (!VAPID_KEY) {
    logEvent("Errors", "Push subscribe failed: no VAPID public key");
    return null;
  }
  const permission = await Notification.requestPermission();
  if (permission !== "granted") {
    setPushOptIn(false);
    return null;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(VAPID_KEY) as BufferSource,
    });
    setPushOptIn(true);
    logEvent("General", "Push subscription created");
    return sub;
  } catch (err) {
    logEvent("Errors", `Push subscribe failed: ${String(err)}`);
    setPushOptIn(false);
    return null;
  }
}

export async function unsubscribePush(): Promise<void> {
  if (!pushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
  } catch (err) {
    logEvent("Errors", `Push unsubscribe failed: ${String(err)}`);
  }
  setPushOptIn(false);
}

export function subscriptionToJson(sub: PushSubscription | null): any {
  return sub ? sub.toJSON() : null;
}