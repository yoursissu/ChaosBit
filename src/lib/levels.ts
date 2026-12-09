const XP_KEY = "chaosbit:user:xp";
const DAILY_LISTEN_KEY = "chaosbit:user:xp:daily-listening";
const LIKED_KEY = "chaosbit:user:xp:liked";
const PLAYLIST_ADD_KEY = "chaosbit:user:xp:playlist-adds";
const SIGNIN_KEY = "chaosbit:user:xp:signin";

export const LEVEL_THRESHOLDS = [0, 100, 250, 500, 850, 1300, 1900, 2600, 3400, 4300, 5400];
export const LEVEL_TITLES = [
  "Newcomer",
  "Listener",
  "Explorer",
  "Fan",
  "Enthusiast",
  "Connoisseur",
  "Curator",
  "Aficionado",
  "Maestro",
  "Virtuoso",
  "Legend",
];

export interface LevelResult {
  total: number;
  oldLevel: number;
  newLevel: number;
  leveledUp: boolean;
  title: string;
}

export interface LevelInfo {
  level: number;
  title: string;
  floor: number;
  next: number | null;
  remaining: number;
  ratio: number;
  max: boolean;
}

export function getXP(): number {
  const raw = localStorage.getItem(XP_KEY);
  const n = raw ? Number(raw) : 0;
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function setXP(value: number): void {
  localStorage.setItem(XP_KEY, String(Math.max(0, Math.floor(value))));
}

export function getLevel(xp: number): number {
  let level = 0;
  for (let i = LEVEL_THRESHOLDS.length - 1; i >= 0; i--) {
    if (xp >= LEVEL_THRESHOLDS[i]) {
      level = i;
      break;
    }
  }
  if (level > 10) level = 10;
  return level;
}

export function levelInfo(xp: number): LevelInfo {
  const level = getLevel(xp);
  const max = level === 10;
  const floor = LEVEL_THRESHOLDS[level];
  const next = max ? null : LEVEL_THRESHOLDS[level + 1];
  const remaining = max ? 0 : (next as number) - xp;
  const span = max ? 1 : (next as number) - floor;
  const ratio = max ? 1 : Math.min(1, Math.max(0, (xp - floor) / span));
  return { level, title: LEVEL_TITLES[level], floor, next, remaining, ratio, max };
}

export function addXP(amount: number): LevelResult {
  const oldXp = getXP();
  const oldLevel = getLevel(oldXp);
  const newXp = oldXp + Math.max(0, Math.floor(amount));
  setXP(newXp);
  const newLevel = getLevel(newXp);
  return {
    total: newXp,
    oldLevel,
    newLevel,
    leveledUp: newLevel > oldLevel,
    title: LEVEL_TITLES[newLevel],
  };
}

function readDaily(): { date: string; amount: number } {
  try {
    const raw = localStorage.getItem(DAILY_LISTEN_KEY);
    if (!raw) return { date: "", amount: 0 };
    const parsed = JSON.parse(raw) as { date?: string; amount?: number };
    return { date: parsed.date ?? "", amount: typeof parsed.amount === "number" ? parsed.amount : 0 };
  } catch {
    return { date: "", amount: 0 };
  }
}

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function awardListeningXP(amount = 10): { awarded: number; level: LevelResult | null } {
  const today = todayKey();
  const rec = readDaily();
  const base = rec.date === today ? rec : { date: today, amount: 0 };
  const remaining = Math.max(0, 300 - base.amount);
  const award = Math.min(amount, remaining);
  if (award <= 0) return { awarded: 0, level: null };
  base.amount += award;
  localStorage.setItem(DAILY_LISTEN_KEY, JSON.stringify(base));
  const level = addXP(award);
  return { awarded: award, level };
}

function readSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr.filter((x) => typeof x === "string")) : new Set();
  } catch {
    return new Set();
  }
}

function writeSet(key: string, set: Set<string>): void {
  try {
    localStorage.setItem(key, JSON.stringify([...set]));
  } catch {
    /* ignore */
  }
}

export function awardLikeXP(trackId: string): { awarded: number; level: LevelResult | null } {
  const set = readSet(LIKED_KEY);
  if (set.has(trackId)) return { awarded: 0, level: null };
  set.add(trackId);
  writeSet(LIKED_KEY, set);
  const level = addXP(5);
  return { awarded: 5, level };
}

export function awardPlaylistCreateXP(): { awarded: number; level: LevelResult | null } {
  const level = addXP(10);
  return { awarded: 10, level };
}

export function awardPlaylistAddXP(playlistId: string, trackId: string): { awarded: number; level: LevelResult | null } {
  const key = `${playlistId}:${trackId}`;
  const set = readSet(PLAYLIST_ADD_KEY);
  if (set.has(key)) return { awarded: 0, level: null };
  set.add(key);
  writeSet(PLAYLIST_ADD_KEY, set);
  const level = addXP(5);
  return { awarded: 5, level };
}

export function awardSignInXP(): { awarded: number; level: LevelResult | null } {
  if (localStorage.getItem(SIGNIN_KEY)) return { awarded: 0, level: null };
  localStorage.setItem(SIGNIN_KEY, "1");
  const level = addXP(25);
  return { awarded: 25, level };
}