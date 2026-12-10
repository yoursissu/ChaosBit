import type { Track } from "../types";

export const QUEUE_SHARE_PREFIX = "CBQ1:";

const MAX_SHARED = 100;

export function buildQueueShareText(title: string, tracks: Track[]): { text: string; capped: boolean } {
  const capped = tracks.length > MAX_SHARED;
  const ids = tracks.slice(0, MAX_SHARED).map((t) => t.id).filter(Boolean);
  const count = tracks.length;

  const head = `ChaosBit queue: ${title || "Shared queue"} (${count} track${count === 1 ? "" : "s"}${capped ? `, first ${MAX_SHARED} shared` : ""})`;
  const code = `${QUEUE_SHARE_PREFIX}${ids.join(",")}`;
  return { text: `${head}\n${code}`, capped };
}

export function parseQueueShareText(text: string): string[] | null {
  const idx = text.indexOf(QUEUE_SHARE_PREFIX);
  if (idx < 0) return null;
  const payload = text.slice(idx + QUEUE_SHARE_PREFIX.length);
  const token = payload.split(/\s/)[0];
  const ids = token.split(",").map((s) => s.trim()).filter(Boolean);
  return ids.length ? ids : null;
}

export async function shareText(title: string, text: string): Promise<void> {
  try {
    const { Share } = await import("@capacitor/share");
    await Share.share({ title, text, dialogTitle: "Share queue" });
  } catch {
    try {
      await navigator.clipboard?.writeText(text);
    } catch {
      // ignore — caller shows toast
    }
  }
}