import { Capacitor, registerPlugin } from "@capacitor/core";

export type BgAudioControl = {
  action: "play" | "pause" | "next" | "prev" | "seek";
  position?: number;
};

export type BgAudioFocus = { type: "loss" | "transient" | "duck" | "gain" };

export type BgPermission = "granted" | "denied" | "prompt" | "unsupported";

let plugin: any = null;
try {
  plugin = registerPlugin("BackgroundAudio");
} catch {
  plugin = null;
}

function isNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export type BgMeta = { title: string; artist: string; album?: string; artworkUrl?: string; playing?: boolean; position?: number; duration?: number };

export async function bgStart(meta: BgMeta): Promise<void> {
  if (!isNative() || !plugin) return;
  try { await plugin.start(meta); } catch { /* ignore */ }
}

export async function bgStop(): Promise<void> {
  if (!isNative() || !plugin) return;
  try { await plugin.stop(); } catch { /* ignore */ }
}

export async function bgUpdate(meta: BgMeta): Promise<void> {
  if (!isNative() || !plugin) return;
  try { await plugin.update(meta); } catch { /* ignore */ }
}

export function bgIsNative(): boolean {
  return isNative();
}

/** Current state of the Android notification permission that background playback needs. */
export async function bgCheckNotificationsPermission(): Promise<BgPermission> {
  if (!isNative() || !plugin) return "unsupported";
  let perm: BgPermission = "prompt";
  try {
    const r = await plugin.checkPermissions();
    const s = r?.notifications;
    if (s === "granted" || s === "denied" || s === "prompt") perm = s;
  } catch { /* fall back to the system state below */ }
  // "prompt" means the user was never asked on Android 13 and later. Keep it so
  // the system dialog can still show.
  if (perm === "prompt") return "prompt";
  // The permission alone is not the truth: Android below 13 reports it as
  // granted, and on every version the user can switch the app's notifications
  // off. The system setting is the real state, so use it when it is readable.
  try {
    const e = await plugin.areNotificationsEnabled();
    if (e && typeof e.enabled === "boolean") {
      return e.enabled ? "granted" : "denied";
    }
  } catch { /* fall back to the permission result */ }
  return perm;
}

export async function bgRequestNotificationsPermission(): Promise<boolean> {
  if (!isNative() || !plugin) return true;
  let granted = false;
  try {
    const r = await plugin.requestPermissions();
    granted = r?.notifications === "granted";
  } catch {
    granted = false;
  }
  if (!granted) {
    // On Android below 13 there is no runtime dialog; the system state is the
    // only truth, so read it back instead of reporting a false denial.
    try {
      const e = await plugin.areNotificationsEnabled();
      granted = !!e?.enabled;
    } catch { /* keep the dialog result */ }
  }
  return granted;
}

/** Open this app's notification settings so the user can turn them back on. */
export async function bgOpenNotificationSettings(): Promise<void> {
  if (!isNative() || !plugin) return;
  try { await plugin.openNotificationSettings(); } catch { /* ignore */ }
}

export function bgAddControlListener(cb: (e: BgAudioControl) => void): () => void {
  if (!isNative() || !plugin) return () => {};
  let handle: any = null;
  plugin.addListener("control", (e: any) => cb(e as BgAudioControl)).then((h: any) => { handle = h; }).catch(() => {});
  return () => { try { handle?.remove?.(); } catch { /* ignore */ } };
}

export async function bgGetAutoplay(): Promise<boolean> {
  if (!isNative() || !plugin) return false;
  try {
    const r = await plugin.getAutoplay();
    return !!r?.autoplay;
  } catch {
    return false;
  }
}

export function bgAddFocusListener(cb: (e: BgAudioFocus) => void): () => void {
  if (!isNative() || !plugin) return () => {};
  let handle: any = null;
  plugin.addListener("audioFocus", (e: any) => cb(e as BgAudioFocus)).then((h: any) => { handle = h; }).catch(() => {});
  return () => { try { handle?.remove?.(); } catch { /* ignore */ } };
}