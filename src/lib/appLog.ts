export type LogCategory = "All" | "Errors" | "Playback" | "Updates";

export interface LogEntry {
  id: string;
  at: number;
  level: "info" | "error" | "warn";
  category: "Errors" | "Playback" | "Updates" | "General";
  message: string;
}

const KEY = "chaosbit:applog:v1";
const MAX = 500;

function read(): LogEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as LogEntry[]) : [];
  } catch {
    return [];
  }
}

function write(list: LogEntry[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX)));
  } catch {
    /* ignore */
  }
}

export function logEvent(
  category: LogEntry["category"],
  message: string,
  level: LogEntry["level"] = "info"
): void {
  const entry: LogEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    at: Date.now(),
    level,
    category,
    message,
  };
  const next = [entry, ...read()].slice(0, MAX);
  write(next);
}

export function readLogs(): LogEntry[] {
  return read();
}

export function clearLogs(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export function exportLogsText(): string {
  return read()
    .map((e) => `${new Date(e.at).toISOString()} [${e.level.toUpperCase()}] [${e.category}] ${e.message}`)
    .join("\n");
}
