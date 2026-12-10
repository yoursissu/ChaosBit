import type { Track } from "../types";

const DB_NAME = "chaosbit-offline";
const STORE = "tracks";
const STORE_QUEUE = "queue";
const STORE_LYRICS = "lyrics";
const VERSION = 3;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(STORE_QUEUE)) db.createObjectStore(STORE_QUEUE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(STORE_LYRICS)) db.createObjectStore(STORE_LYRICS, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export interface StoredDownload {
  id: string;
  track: Track;
  blob: Blob;
  /** Cached cover image, best-effort. Absent when fetch failed or invalid. */
  artworkBlob?: Blob;
  savedAt: number;
  source?: "manual" | "auto";
}

async function fetchArtworkBlob(url: string, trackId: string): Promise<Blob | undefined> {
  if (!url) return undefined;
  try {
    const res = await fetch(url);
    if (!res.ok) {
      console.warn(`[chaosbit] artwork fetch failed for ${trackId}: HTTP ${res.status}`);
      return undefined;
    }
    const blob = await res.blob();
    if (!blob.type.startsWith("image/")) {
      console.warn(`[chaosbit] artwork for ${trackId} is not an image (${blob.type})`);
      return undefined;
    }
    // Validate the bytes actually decode as an image.
    const ok = await new Promise<boolean>((resolve) => {
      const objectUrl = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(true);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(false);
      };
      img.src = objectUrl;
    });
    if (!ok) {
      console.warn(`[chaosbit] artwork for ${trackId} is corrupt or undecodable`);
      return undefined;
    }
    return blob;
  } catch (err) {
    console.warn(`[chaosbit] artwork fetch failed for ${trackId}:`, err);
    return undefined;
  }
}

export async function saveDownload(track: Track, source: "manual" | "auto" = "manual"): Promise<StoredDownload> {
  const res = await fetch(track.src);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  const blob = await res.blob();
  // Artwork is best-effort: never blocks or fails the audio download.
  const artworkBlob = await fetchArtworkBlob(track.artwork, track.id);
  const record: StoredDownload = { id: track.id, track, blob, artworkBlob, savedAt: Date.now(), source };
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  return record;
}

export async function listDownloads(): Promise<StoredDownload[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).getAll();
    req.onsuccess = () => resolve((req.result as StoredDownload[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteDownload(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearDownloads(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export interface StoredLyrics {
  id: string;
  track: any;
  result: any;
  savedAt: number;
  liked: boolean;
}

export async function getLyricsCache(id: string): Promise<StoredLyrics | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_LYRICS, "readonly");
    const req = tx.objectStore(STORE_LYRICS).get(id);
    req.onsuccess = () => resolve((req.result as StoredLyrics) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function saveLyricsCache(record: StoredLyrics): Promise<void> {
  const db = await openDb();
  // evict if needed
  const all: StoredLyrics[] = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_LYRICS, "readonly");
    const req = tx.objectStore(STORE_LYRICS).getAll();
    req.onsuccess = () => resolve((req.result as StoredLyrics[]) ?? []);
    req.onerror = () => reject(req.error);
  });
  if (all.length >= 200 && !all.some((r) => r.id === record.id)) {
    const pool = all.filter((r) => !r.liked && r.id !== record.id);
    const candidates = pool.length ? pool : all.filter((r) => r.id !== record.id);
    candidates.sort((a, b) => a.savedAt - b.savedAt);
    if (candidates[0]) {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_LYRICS, "readwrite");
        tx.objectStore(STORE_LYRICS).delete(candidates[0].id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    }
  }
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_LYRICS, "readwrite");
    tx.objectStore(STORE_LYRICS).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function listLyricsCache(): Promise<StoredLyrics[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_LYRICS, "readonly");
    const req = tx.objectStore(STORE_LYRICS).getAll();
    req.onsuccess = () => resolve((req.result as StoredLyrics[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteLyricsCache(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_LYRICS, "readwrite");
    tx.objectStore(STORE_LYRICS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}