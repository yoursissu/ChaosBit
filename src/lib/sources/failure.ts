import type {
  FailureCategory,
  FailureReason,
  ResolveAttempt,
  ResolveDiagnostic,
} from "./types";

/** True for categories that mean the server could not be reached. */
export function isUnreachableCategory(category: FailureCategory | undefined): boolean {
  return category === "http-5xx" || category === "network" || category === "timeout";
}

/**
 * Classify one failed source attempt. This is the only place that reads
 * status codes or error text to decide what kind of failure happened.
 */
export function classifyFailureCategory(input: {
  status?: number;
  message?: string;
  timedOut?: boolean;
  network?: boolean;
}): FailureCategory {
  if (input.timedOut) return "timeout";
  if (input.status === 401 || input.status === 403) return "auth-wall";
  if (typeof input.status === "number" && input.status >= 500) return "http-5xx";
  const msg = (input.message ?? "").toLowerCase();
  if (msg.includes("login_required") || msg.includes("blocked") || msg.includes("denied") || msg.includes("refused")) {
    return "auth-wall";
  }
  if (msg.includes("timed out") || msg.includes("timeout")) return "timeout";
  if (input.network || msg.includes("failed to fetch") || msg.includes("networkerror") || msg.includes("network")) {
    return "network";
  }
  return "bad-data";
}

/** Decide blocked/unreachable only from attempt categories. */
export function reasonFromAttemptCategories(categories: (FailureCategory | undefined)[]): FailureReason | null {
  const known = categories.filter((c): c is FailureCategory => !!c);
  if (!known.length) return null;
  const wall = known.filter((c) => c === "auth-wall").length;
  const unreachable = known.filter(isUnreachableCategory).length;
  if (wall > 0 && wall + unreachable === known.length) return "blocked";
  if (unreachable === known.length) return "unreachable";
  return null;
}

export function pickFailureCategory(
  categories: (FailureCategory | undefined)[],
  reason: FailureReason
): FailureCategory {
  const known = categories.filter((c): c is FailureCategory => !!c);
  if (reason === "blocked") return known.find((c) => c === "auth-wall") ?? "auth-wall";
  if (reason === "unreachable") return known.find(isUnreachableCategory) ?? "network";
  return known[0] ?? "bad-data";
}

/** Old records without a reason display as unknown. */
export function reasonLabel(reason?: FailureReason | null): string {
  return reason ?? "unknown";
}

/** Host only, with no credentials, path, query or fragment. */
export function hostOfUrl(raw: string): string {
  if (!raw) return "";
  try {
    return new URL(raw).host;
  } catch {
    return raw.split(/[/?#]/)[0] ?? "";
  }
}

/** URL without credentials, query string or fragment. */
export function stripUrl(raw: string): string {
  if (!raw) return "";
  try {
    const url = new URL(raw);
    return `${url.origin}${url.pathname}`;
  } catch {
    return raw.split(/[?#]/)[0] ?? "";
  }
}

/** Replace every URL in text with its stripped form. */
export function scrubUrlText(text: string): string {
  return text.replace(/https?:\/\/[^\s]+/gi, (match) => stripUrl(match));
}

export function scrubDiagnostic(d: ResolveDiagnostic): ResolveDiagnostic {
  return {
    ...d,
    streamUrl: d.streamUrl ? stripUrl(d.streamUrl) : d.streamUrl,
    error: d.error ? scrubUrlText(d.error) : d.error,
    attempts: Array.isArray(d.attempts)
      ? d.attempts.map((a) => ({ ...a, error: a.error ? scrubUrlText(a.error) : a.error }))
      : [],
  };
}

export function scrubDiagnostics(list: ResolveDiagnostic[]): ResolveDiagnostic[] {
  return list.map(scrubDiagnostic);
}

/** Playback error text with host and stripped URL only. Never a full token URL. */
export function formatPlaybackErrorDetail(url: string, mimeType?: string, code?: number): string {
  const host = hostOfUrl(url);
  const safeUrl = stripUrl(url);
  return `playback failed: host=${host}${mimeType ? ` mime=${mimeType}` : ""}${
    code !== undefined ? ` code=${code}` : ""
  }${safeUrl ? ` url=${safeUrl}` : ""}`;
}

/** Add a playback attempt without changing the resolve error or reason. */
export function appendPlaybackAttempt(
  diag: ResolveDiagnostic,
  detail: string,
  host: string,
  at = Date.now()
): ResolveDiagnostic {
  const attempt: ResolveAttempt = {
    stage: "playback",
    instance: host,
    error: detail,
    ok: false,
    at,
    category: "bad-data",
  };
  return { ...diag, attempts: [...(diag.attempts ?? []), attempt] };
}

// ---------- per-day honest stats ----------

export interface DayStats {
  date: string;
  attempts: number;
  success: number;
  fail: number;
}

export function dayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function normalizeDayStats(stored: DayStats | null, now = new Date()): DayStats {
  const today = dayKey(now);
  if (!stored || stored.date !== today) return { date: today, attempts: 0, success: 0, fail: 0 };
  return stored;
}

export function nextDayStats(stored: DayStats | null, ok: boolean, now = new Date()): DayStats {
  const base = normalizeDayStats(stored, now);
  return {
    date: base.date,
    attempts: base.attempts + 1,
    success: base.success + (ok ? 1 : 0),
    fail: base.fail + (ok ? 0 : 1),
  };
}

// ---------- fast-fail server wall cache ----------

export const SERVER_WALL_TTL_MS = 5 * 60 * 1000;

export interface ServerWall {
  category: FailureCategory;
  serversTried: number;
  serversBlocked: number;
  at: number;
  attempts: ResolveAttempt[];
}

let serverWall: ServerWall | null = null;

export function rememberServerWall(wall: Omit<ServerWall, "at">, now = Date.now()): void {
  serverWall = { ...wall, at: now };
}

export function getServerWall(now = Date.now()): ServerWall | null {
  if (!serverWall) return null;
  if (now - serverWall.at > SERVER_WALL_TTL_MS) {
    serverWall = null;
    return null;
  }
  return serverWall;
}

export function clearServerWall(): void {
  serverWall = null;
}

// ---------- auto-retry decision ----------

export function shouldAutoRetryPlayback(playback: {
  state: string;
  reason?: FailureReason | null;
}): boolean {
  return playback.state === "error" && (playback.reason === "blocked" || playback.reason === "unreachable");
}

/** Retry the current track once after a server change. No loop. */
export function retryAfterServerChange(
  playback: { state: string; reason?: FailureReason | null },
  retry: () => void
): boolean {
  if (!shouldAutoRetryPlayback(playback)) return false;
  retry();
  return true;
}
