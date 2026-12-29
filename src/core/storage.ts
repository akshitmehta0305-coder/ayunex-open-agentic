/**
 * Real IndexedDB persistence layer with automatic in-memory fallback
 * (for private browsing / Node unit tests without indexedDB).
 */
const DB_NAME = "ayunex-5-open-agentic";
const DB_VERSION = 1;
const STORES = [
  "memories",
  "graph_edges",
  "notes",
  "messages",
  "receipts",
  "plugins",
  "kv",
] as const;

export type StoreName = (typeof STORES)[number];

const memoryFallback = new Map<string, Map<string, unknown>>();

function getFallbackStore(store: StoreName): Map<string, unknown> {
  let s = memoryFallback.get(store);
  if (!s) {
    s = new Map<string, unknown>();
    memoryFallback.set(store, s);
  }
  return s;
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== "undefined" && indexedDB !== null;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORES) {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath: "id" });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
  });
  return dbPromise;
}

export async function dbGetAll<T extends { id: string }>(store: StoreName): Promise<T[]> {
  if (!hasIndexedDb()) {
    return Array.from(getFallbackStore(store).values()) as T[];
  }
  try {
    const db = await openDb();
    return await new Promise<T[]>((resolve, reject) => {
      const tx = db.transaction(store, "readonly");
      const req = tx.objectStore(store).getAll();
      req.onsuccess = () => resolve((req.result || []) as T[]);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return Array.from(getFallbackStore(store).values()) as T[];
  }
}

export async function dbPut<T extends { id: string }>(store: StoreName, item: T): Promise<void> {
  if (!hasIndexedDb()) {
    getFallbackStore(store).set(item.id, item);
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    getFallbackStore(store).set(item.id, item);
  }
}

export async function dbPutMany<T extends { id: string }>(store: StoreName, items: T[]): Promise<void> {
  if (!items.length) return;
  if (!hasIndexedDb()) {
    const s = getFallbackStore(store);
    for (const item of items) s.set(item.id, item);
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(store, "readwrite");
      const os = tx.objectStore(store);
      for (const item of items) os.put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const s = getFallbackStore(store);
    for (const item of items) s.set(item.id, item);
  }
}

export async function dbDelete(store: StoreName, id: string): Promise<void> {
  if (!hasIndexedDb()) {
    getFallbackStore(store).delete(id);
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    getFallbackStore(store).delete(id);
  }
}

export async function dbClear(store: StoreName): Promise<void> {
  if (!hasIndexedDb()) {
    getFallbackStore(store).clear();
    return;
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(store, "readwrite");
      tx.objectStore(store).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    getFallbackStore(store).clear();
  }
}

export async function dbClearAll(): Promise<void> {
  await Promise.all(STORES.map((s) => dbClear(s)));
}

export async function dbExportAll(): Promise<Record<StoreName, unknown[]>> {
  const entries = await Promise.all(
    STORES.map(async (s) => [s, await dbGetAll(s as StoreName)] as const),
  );
  return Object.fromEntries(entries) as Record<StoreName, unknown[]>;
}
