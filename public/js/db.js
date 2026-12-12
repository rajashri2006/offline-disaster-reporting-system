// IndexedDB wrapper: reports are stored ON THE DEVICE first, so nothing is lost offline.
const DB_NAME = 'disaster-db';
const STORE = 'reports';

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function run(mode, fn) {
  return openDB().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        let out;
        fn(t.objectStore(STORE), (v) => (out = v));
        t.oncomplete = () => resolve(out);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      })
  );
}

export const ReportDB = {
  put: (report) => run('readwrite', (s) => s.put(report)),
  getAll: () =>
    run('readonly', (s, set) => {
      const q = s.getAll();
      q.onsuccess = () => set(q.result);
    }),
  // Read-modify-write in ONE transaction so concurrent updates never overwrite each other.
  patch: (id, change) =>
    run('readwrite', (s) => {
      const g = s.get(id);
      g.onsuccess = () => {
        if (!g.result) return;
        change(g.result);
        s.put(g.result);
      };
    }),
};
