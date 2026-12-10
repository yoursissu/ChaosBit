import { supabase } from "./room";

export function playlistChannelName(code: string) {
  return `playlist:${code.toUpperCase()}`;
}

export function isCollabConfigured() {
  return !!supabase;
}

export async function broadcastPlaylist(code: string, event: string, payload: any) {
  if (!supabase) return;
  const ch = supabase.channel(playlistChannelName(code));
  await ch.send({ type: "broadcast", event, payload });
}

export function subscribePlaylist(code: string, handlers: Record<string, (payload: any) => void>) {
  if (!supabase) return () => {};
  const client = supabase;
  const ch = client.channel(playlistChannelName(code));
  for (const ev of Object.keys(handlers)) {
    ch.on("broadcast", { event: ev }, (msg: any) => handlers[ev](msg.payload));
  }
  ch.subscribe();
  return () => {
    try { if (supabase) supabase.removeChannel(ch); } catch { /* ignore */ }
  };
}
