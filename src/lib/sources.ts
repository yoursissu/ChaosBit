export type SourceType = "generic" | "subsonic" | "custom";

export interface Source {
  id: string;
  name: string;
  baseUrl: string;
  type: SourceType;
  headers: Record<string, string>;
  enabled: boolean;
  lastHealth?: { ok: boolean; status?: number; message?: string; at: number };
}

const KEY = "chaosbit:sources:v1";

function read(): Source[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Source[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(list: Source[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}

export function listSources(): Source[] {
  return read();
}

export function saveSource(src: Source) {
  const list = read();
  const idx = list.findIndex((s) => s.id === src.id);
  if (idx >= 0) list[idx] = src;
  else list.push(src);
  write(list);
}

export function deleteSource(id: string) {
  write(read().filter((s) => s.id !== id));
}

export function newSourceId(): string {
  return `src_${Math.random().toString(36).slice(2, 10)}`;
}

/** Normalize base URL (strip trailing slash). */
export function normalizeBase(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

/** Health check: GET base URL (or base/health) with configured headers. */
export async function healthCheck(src: Source): Promise<{ ok: boolean; status?: number; message?: string }> {
  const base = normalizeBase(src.baseUrl);
  const candidates = [`${base}/health`, base];
  for (const url of candidates) {
    try {
      const res = await fetch(url, { method: "GET", headers: src.headers, mode: "cors" });
      const result = { ok: res.ok, status: res.status, message: res.ok ? "OK" : `HTTP ${res.status}` };
      const updated: Source = { ...src, lastHealth: { ...result, at: Date.now() } };
      saveSource(updated);
      return result;
    } catch (e) {
      // try next candidate
      if (url === candidates[candidates.length - 1]) {
        const result = { ok: false, message: e instanceof Error ? e.message : "Network error" };
        saveSource({ ...src, lastHealth: { ...result, at: Date.now() } });
        return result;
      }
    }
  }
  return { ok: false, message: "No candidates" };
}

/** Test a search endpoint if the source exposes one (GET base/search?q=...). */
export async function testSource(src: Source, query = "test"): Promise<{ ok: boolean; message: string; count?: number }> {
  const base = normalizeBase(src.baseUrl);
  const url = `${base}/search?q=${encodeURIComponent(query)}`;
  try {
    const res = await fetch(url, { headers: src.headers, mode: "cors" });
    if (!res.ok) {
      const r = { ok: false, message: `HTTP ${res.status}` };
      saveSource({ ...src, lastHealth: { ok: false, status: res.status, message: r.message, at: Date.now() } });
      return r;
    }
    const data = await res.json().catch(() => null);
    const count = Array.isArray(data) ? data.length : (data?.results?.length ?? data?.tracks?.length ?? 0);
    const r = { ok: true, message: `OK · ${count} result(s)`, count };
    saveSource({ ...src, lastHealth: { ok: true, status: res.status, message: r.message, at: Date.now() } });
    return r;
  } catch (e) {
    const r = { ok: false, message: e instanceof Error ? e.message : "Network error" };
    saveSource({ ...src, lastHealth: { ok: false, message: r.message, at: Date.now() } });
    return r;
  }
}