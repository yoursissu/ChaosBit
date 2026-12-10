import { Capacitor, registerPlugin } from "@capacitor/core";

export type BgAudioControl = {
  action: "play" | "pause" | "next" | "prev" | "seek";
  position?: number;
};

export type BgAudioFocus = { type: "loss" | "transient" | "duck" | "gain" };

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

export async function bgRequestNotificationsPermission(): Promise<boolean> {
  if (!isNative() || !plugin) return true;
  try {
    const r = await plugin.requestPermissions();
    return r?.notifications === "granted";
  } catch {
    return true;
  }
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