import { createClient, type RealtimeChannel } from "@supabase/supabase-js";
import { supabaseUrl, supabaseKey } from "./cloud";

export const supabase = supabaseUrl && supabaseKey
  ? createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false } })
  : null;

export function cloudConfigured(): boolean { return !!supabase; }

export type RoomMember = { userId: string; name: string; host: boolean };
export type RoomPlayback = {
  track: { id: string; title: string; artist: string; album?: string; artwork?: string; duration?: number; youtubeId?: string } | null;
  positionSeconds: number;
  playing: boolean;
  sentAt: number;
};

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

export function genRoomCode(): string {
  let code = "";
  for (let i = 0; i < 6; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return code;
}

export type RoomChannel = RealtimeChannel;
export function channelName(code: string) { return `room:${code.toUpperCase()}`; }