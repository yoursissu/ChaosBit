import type { Track } from "../types";

const DB_NAME = "chaosbit-offline";
const STORE = "tracks";
const STORE_QUEUE = "queue";
const VERSION = 2;

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(STORE_QUEUE)) db.createObjectStore(STORE_QUEUE, { keyPath: "id" });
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