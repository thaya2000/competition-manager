/** Unfinished work kept on this device (IndexedDB, so chosen pictures survive too). Every call is best effort. */
const STORE = "drafts";

function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return new Promise((resolve) => {
    try {
      const open = indexedDB.open("competition-manager", 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onerror = () => resolve(undefined);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction(STORE, mode);
        const req = work(tx.objectStore(STORE));
        tx.oncomplete = () => { db.close(); resolve(req.result); };
        tx.onerror = tx.onabort = () => { db.close(); resolve(undefined); };
      };
    } catch {
      resolve(undefined);
    }
  });
}

export const loadDraft = <T,>(key: string) => run<T>("readonly", (s) => s.get(key) as IDBRequest<T>);
export const saveDraft = (key: string, value: unknown) => run("readwrite", (s) => s.put(value, key));
export const clearDraft = (key: string) => run("readwrite", (s) => s.delete(key));
