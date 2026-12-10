import type { Track } from "../types";

const DB_NAME = "chaosbit-offline";
const STORE_TRACKS = "tracks";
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
      if (!db.objectStoreNames.contains(STORE_TRACKS)) db.createObjectStore(STORE_TRACKS, { keyPath: "id" });
      if (!db.objectStoreNames.contains(STORE_QUEUE)) db.createObjectStore(STORE_QUEUE, { keyPath: "id" });
      if (!db.objectStoreNames.contains(STORE_LYRICS)) db.createObjectStore(STORE_LYRICS, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export interface PersistedQueueItem {
  id: string;
  track: Track;
  source: "manual" | "auto";
  status: string;
  progress: number;
  total: number;
  error?: string;
  createdAt: number;
  partialBlob?: Blob;
  retryCount: number;
  autoRetryScheduled?: boolean;
  silent?: boolean;
}

export async function listQueue(): Promise<PersistedQueueItem[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, "readonly");
    const req = tx.objectStore(STORE_QUEUE).getAll();
    req.onsuccess = () => resolve((req.result as PersistedQueueItem[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

export async function putQueueItem(item: PersistedQueueItem): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, "readwrite");
    tx.objectStore(STORE_QUEUE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteQueueItem(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, "readwrite");
    tx.objectStore(STORE_QUEUE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
