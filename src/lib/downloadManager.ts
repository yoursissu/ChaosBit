import type { Track } from "../types";
import type { Settings } from "../types";
import { PlaybackFailure, resolveTrackStream } from "./streams";
import {
  putQueueItem,
  deleteQueueItem,
  listQueue,
} from "./downloadDb";

export type DownloadStatus = "queued" | "downloading" | "paused" | "failed" | "waiting" | "done";

export interface DownloadQueueItem {
  id: string;
  track: Track;
  source: "manual" | "auto";
  status: DownloadStatus;
  progress: number;
  total: number;
  error?: string;
  createdAt: number;
  partialBlob?: Blob;
  retryCount: number;
  autoRetryScheduled?: boolean;
  silent?: boolean;
}

export interface DownloadManagerOptions {
  getSettings: () => Settings;
  getUsedBytes: () => number;
  getTier: () => "high" | "balanced" | "saver";
  onComplete: (track: Track, blob: Blob, artworkBlob: Blob | undefined, source: "manual" | "auto") => void;
  onRemoveDownload?: (id: string) => void;
  toast: (msg: string) => void;
}

export class DownloadManager {
  private items: DownloadQueueItem[] = [];
  private listeners = new Set<(items: DownloadQueueItem[]) => void>();
  private processing = false;
  private currentAbort: AbortController | null = null;
  private currentId: string | null = null;
  private opts: DownloadManagerOptions;
  private networkOnline = typeof navigator !== "undefined" ? navigator.onLine : true;
  private autoRetryTimers = new Map<string, number>();

  constructor(opts: DownloadManagerOptions) {
    this.opts = opts;
    this.load();
    if (typeof window !== "undefined") {
      window.addEventListener("online", () => {
        this.networkOnline = true;
        // resume waiting items
        for (const it of this.items) {
          if (it.status === "waiting") it.status = "queued";
        }
        this.persistAll();
        this.notify();
        void this.process();
      });
      window.addEventListener("offline", () => {
        this.networkOnline = false;
        if (this.currentAbort) this.currentAbort.abort();
      });
    }
  }

  private async load() {
    try {
      const rows = await listQueue();
      this.items = rows.map((r) => ({
        id: r.id,
        track: r.track,
        source: r.source,
        status: r.status as DownloadStatus,
        progress: r.progress,
        total: r.total,
        error: r.error,
        createdAt: r.createdAt,
        partialBlob: r.partialBlob,
        retryCount: r.retryCount ?? 0,
        autoRetryScheduled: r.autoRetryScheduled,
        silent: r.silent,
      }));
    } catch {
      this.items = [];
    }
    this.notify();
    void this.process();
  }

  subscribe(cb: (items: DownloadQueueItem[]) => void) {
    this.listeners.add(cb);
    cb([...this.items]);
    return () => this.listeners.delete(cb);
  }

  private notify() {
    const snap = [...this.items];
    for (const cb of this.listeners) cb(snap);
  }

  private persist(item: DownloadQueueItem) {
    void putQueueItem({
      id: item.id,
      track: item.track,
      source: item.source,
      status: item.status,
      progress: item.progress,
      total: item.total,
      error: item.error,
      createdAt: item.createdAt,
      partialBlob: item.partialBlob,
      retryCount: item.retryCount,
      autoRetryScheduled: item.autoRetryScheduled,
      silent: item.silent,
    });
  }

  private persistAll() {
    for (const it of this.items) this.persist(it);
  }

  private sortQueue() {
    this.items.sort((a, b) => {
      const pa = a.source === "manual" ? 0 : 1;
      const pb = b.source === "manual" ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return a.createdAt - b.createdAt;
    });
  }

  enqueue(track: Track, source: "manual" | "auto", silent = false) {
    if (this.items.some((i) => i.id === track.id && i.status !== "done" && i.status !== "failed")) return;
    // remove old failed entry if retrying? keep
    const item: DownloadQueueItem = {
      id: track.id,
      track,
      source,
      status: "queued",
      progress: 0,
      total: 0,
      createdAt: Date.now(),
      retryCount: 0,
      silent,
    };
    // remove any existing failed entry for same id
    this.items = this.items.filter((i) => !(i.id === track.id && (i.status === "failed" || i.status === "done")));
    this.items.push(item);
    this.sortQueue();
    this.persist(item);
    this.notify();
    void this.process();
  }

  pause(id: string) {
    const it = this.items.find((i) => i.id === id);
    if (!it) return;
    if (it.status === "downloading") {
      if (this.currentAbort) this.currentAbort.abort();
    }
    it.status = "paused";
    this.persist(it);
    this.notify();
  }

  resume(id: string) {
    const it = this.items.find((i) => i.id === id);
    if (!it) return;
    it.status = "queued";
    this.persist(it);
    this.notify();
    void this.process();
  }

  cancel(id: string) {
    const timer = this.autoRetryTimers.get(id);
    if (timer) window.clearTimeout(timer);
    this.autoRetryTimers.delete(id);
    if (this.currentId === id && this.currentAbort) this.currentAbort.abort();
    this.items = this.items.filter((i) => i.id !== id);
    void deleteQueueItem(id);
    this.notify();
  }

  retry(id: string) {
    const it = this.items.find((i) => i.id === id);
    if (!it) return;
    it.status = "queued";
    it.error = undefined;
    it.progress = 0;
    it.total = 0;
    it.partialBlob = undefined;
    it.retryCount = it.retryCount + 1;
    this.persist(it);
    this.notify();
    void this.process();
  }

  private async process() {
    if (this.processing) return;
    this.processing = true;
    try {
      while (true) {
        if (!this.networkOnline) break;
        const item = this.items.find((i) => i.status === "queued");
        if (!item) break;
        await this.runItem(item);
      }
    } finally {
      this.processing = false;
    }
  }

  private async runItem(item: DownloadQueueItem) {
    const settings = this.opts.getSettings();
    // storage limit check
    const limitBytes = settings.storageLimitMB == null ? Infinity : settings.storageLimitMB * 1024 * 1024;
    const estimate = 5 * 1024 * 1024;
    let used = this.opts.getUsedBytes();
    if (item.source === "manual" && used + estimate > limitBytes) {
      // try evict auto downloads
      // eviction handled by caller? We'll attempt via onRemoveDownload of oldest auto
      // Find oldest auto download from store? We don't have list here; skip eviction in manager for simplicity,
      // but attempt one pass by asking store? Instead fail.
    }
    if (used + estimate > limitBytes && limitBytes !== Infinity) {
      item.status = "failed";
      item.error = `Not enough space (limit ${settings.storageLimitMB} MB)`;
      this.persist(item);
      this.notify();
      return;
    }

    item.status = "downloading";
    this.persist(item);
    this.notify();
    this.currentId = item.id;
    const abort = new AbortController();
    this.currentAbort = abort;

    try {
      // resolve stream fresh
      let track = item.track;
      // Only a full YouTube stream is downloaded. A catalogue preview URL is
      // never saved as the song.
      if (!track.streamUrl) {
        const stream = await resolveTrackStream(track, false, this.opts.getTier());
        track = { ...track, src: stream.url, streamUrl: stream.url, duration: stream.duration || track.duration };
        item.track = track;
      } else if (track.src !== track.streamUrl) {
        track = { ...track, src: track.streamUrl };
        item.track = track;
      }

      const headers: Record<string, string> = {};
      let startByte = 0;
      if (item.partialBlob && item.partialBlob.size > 0) {
        startByte = item.partialBlob.size;
        headers["Range"] = `bytes=${startByte}-`;
      }
      const res = await fetch(track.src, { signal: abort.signal, headers });
      if (!res.ok && res.status !== 206) throw new Error(`Network error (${res.status})`);
      const contentRange = res.headers.get("content-range");
      let total = item.total;
      if (contentRange) {
        const m = contentRange.match(/\/(\d+)/);
        if (m) total = Number(m[1]);
      } else {
        const cl = res.headers.get("content-length");
        if (cl) total = (item.partialBlob?.size || 0) + Number(cl);
      }
      if (!total) total = item.total || 0;
      item.total = total;

      const reader = res.body?.getReader();
      const chunks: BlobPart[] = [];
      if (item.partialBlob && res.status !== 206) {
        // server ignored range; restart
        item.partialBlob = undefined;
        item.progress = 0;
        startByte = 0;
      } else if (item.partialBlob && res.status === 206) {
        chunks.push(item.partialBlob);
      }
      let received = startByte;
      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.length;
            item.progress = received;
            if (total) item.total = total;
            // persist progress periodically
            if (received % (256 * 1024) < (value?.length || 0)) {
              item.partialBlob = new Blob(chunks);
              this.persist(item);
            }
            this.notify();
          }
        }
      }
      const blob = new Blob(chunks, { type: res.headers.get("content-type") || "audio/mpeg" });
      // artwork
      let artworkBlob: Blob | undefined;
      try {
        if (track.artwork) {
          const ar = await fetch(track.artwork);
          if (ar.ok) artworkBlob = await ar.blob();
        }
      } catch {
        artworkBlob = undefined;
      }

      // success
      this.opts.onComplete(track, blob, artworkBlob, item.source);
      item.status = "done";
      item.partialBlob = undefined;
      this.currentId = null;
      this.currentAbort = null;
      // remove from queue
      this.items = this.items.filter((i) => i.id !== item.id);
      void deleteQueueItem(item.id);
      this.notify();
    } catch (err: any) {
      this.currentId = null;
      this.currentAbort = null;
      if (abort.signal.aborted) {
        // could be pause or network drop
        if (!this.networkOnline) {
          item.status = "waiting";
          item.partialBlob = item.partialBlob || new Blob([]);
          // store accumulated? we didn't update partialBlob on abort; ensure we saved last
          this.persist(item);
          this.notify();
          return;
        }
        // paused by user: keep partial already persisted
        (item as any).status = "paused";
        this.persist(item);
        this.notify();
        return;
      }
      const failure = err instanceof PlaybackFailure ? err : null;
      const resolveFailed =
        !!failure &&
        (failure.reason === "blocked" ||
          failure.reason === "unreachable" ||
          failure.reason === "no-match" ||
          failure.reason === "no-stream");
      const reason =
        failure?.category === "network" || /network|fetch|failed/i.test(err?.message || "")
          ? "Network lost"
          : err?.message || "Download failed";
      if (!trackResolved(item.track) && resolveFailed) {
        item.error = "Could not resolve stream";
      } else {
        item.error = reason === "Network lost" ? "Network lost" : reason;
      }
      if (item.error === "Network lost" && err?.message) item.error = "Network lost";
      if (resolveFailed) item.error = "Could not resolve stream";
      item.status = "failed";
      this.persist(item);
      this.notify();
      if (!item.silent) this.opts.toast(`Download failed — ${item.error}`);

      // auto-retry once on Wi-Fi after 30s
      if (item.retryCount === 0 && this.networkOnline && (navigator as any).connection?.effectiveType !== "cellular") {
        item.autoRetryScheduled = true;
        this.persist(item);
        const t = window.setTimeout(() => {
          this.autoRetryTimers.delete(item.id);
          const it = this.items.find((i) => i.id === item.id);
          if (it && it.status === "failed") {
            it.status = "queued";
            it.retryCount = 1;
            it.autoRetryScheduled = false;
            this.persist(it);
            this.notify();
            void this.process();
          }
        }, 30000);
        this.autoRetryTimers.set(item.id, t);
      }
    }
  }
}

function trackResolved(t: Track) {
  return !!(t.streamUrl || t.local);
}
