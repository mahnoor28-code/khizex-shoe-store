/**
 * Thin, hand-written promise wrapper over raw IndexedDB.
 *
 * Why IndexedDB instead of LocalStorage (see README for the full writeup):
 *  - LocalStorage's API is fully synchronous, so every read/write blocks
 *    the thread it runs on. For a cart worker doing frequent persistence
 *    that's a real cost; for a Service Worker (`fetch` handler) it isn't
 *    even available at all — SW's have no LocalStorage.
 *  - LocalStorage only stores strings, so structured objects like line
 *    items or queued network requests need manual JSON stringify/parse,
 *    with no schema, no indexes, and a hard ~5MB ceiling.
 *  - IndexedDB is asynchronous, supports structured clone (objects,
 *    arrays, nested data) natively, offers indexes/cursors, and is
 *    available in every context this app needs it: window, dedicated
 *    workers, and the Service Worker.
 *
 * This module has zero dependencies and is imported directly by:
 *  - the main thread (reading cart state for initial render)
 *  - the cart Web Worker (owns writes to the "cart" store)
 *  - the Service Worker (owns writes to the "queue" store)
 */

export const DB_NAME = "khizex-db";
export const DB_VERSION = 1;

export const STORE_CART = "cart";
export const STORE_QUEUE = "queue";

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_CART)) {
        db.createObjectStore(STORE_CART, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        const queueStore = db.createObjectStore(STORE_QUEUE, {
          keyPath: "queueId"
        });
        queueStore.createIndex("by-status", "syncStatus", { unique: false });
        queueStore.createIndex("by-queuedAt", "queuedAt", { unique: false });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed"));
  });

  return dbPromise;
}

function promisifyRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

export async function idbPut<T>(storeName: string, value: T): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, "readwrite");
  await promisifyRequest(tx.objectStore(storeName).put(value));
}

export async function idbGet<T>(storeName: string, key: IDBValidKey): Promise<T | undefined> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, "readonly");
  return promisifyRequest(tx.objectStore(storeName).get(key)) as Promise<T | undefined>;
}

export async function idbGetAll<T>(storeName: string): Promise<T[]> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, "readonly");
  return promisifyRequest(tx.objectStore(storeName).getAll()) as Promise<T[]>;
}

export async function idbDelete(storeName: string, key: IDBValidKey): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, "readwrite");
  await promisifyRequest(tx.objectStore(storeName).delete(key));
}

export async function idbGetAllByIndex<T>(
  storeName: string,
  indexName: string,
  query: IDBValidKey
): Promise<T[]> {
  const db = await openDatabase();
  const tx = db.transaction(storeName, "readonly");
  const index = tx.objectStore(storeName).index(indexName);
  return promisifyRequest(index.getAll(query)) as Promise<T[]>;
}
