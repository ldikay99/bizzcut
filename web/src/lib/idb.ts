// Minimal IndexedDB key-value store (file handles of pending uploads survive a reload).
const DB = 'reel-studio';
const STORE = 'upload-handles';

let dbp: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  if (!dbp)
    dbp = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') return reject(new Error('no IndexedDB'));
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  return dbp;
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const req = fn(d.transaction(STORE, mode).objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

export const idbGet = (k: string) => tx<unknown>('readonly', (s) => s.get(k));
export const idbSet = (k: string, v: unknown) => tx<IDBValidKey>('readwrite', (s) => s.put(v, k));
export const idbDel = (k: string) => tx<undefined>('readwrite', (s) => s.delete(k));
