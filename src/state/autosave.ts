/**
 * Phase 3 — IndexedDB Autosave, Crash Recovery & Unsaved-Changes Guard
 * Autosaves the drawing to IndexedDB every 60s and debounced on change.
 * Offers recovery on load and attaches a beforeunload warning when unsaved.
 */

export const AUTO_DB_NAME = 'antigravity-cad-v2-page-recovery-v1';
const DB_STORE = 'drawings';

export interface RecoveryRecord {
  version: number;
  updatedAt: number;
  drawing: string;
}

function dbOpen(): Promise<IDBDatabase | null> {
  return new Promise(resolve => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    try {
      const req = indexedDB.open(AUTO_DB_NAME, 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(DB_STORE)) {
          req.result.createObjectStore(DB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function readRecovery(): Promise<RecoveryRecord | null> {
  const db = await dbOpen();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(DB_STORE, 'readonly');
      const req = tx.objectStore(DB_STORE).get('current');
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
      tx.oncomplete = () => db.close();
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function writeRecovery(payload: string): Promise<boolean> {
  const db = await dbOpen();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).put(
        { version: 1, updatedAt: Date.now(), drawing: payload } as RecoveryRecord,
        'current'
      );
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function clearRecovery(): Promise<boolean> {
  const db = await dbOpen();
  if (!db) return false;
  return new Promise(resolve => {
    try {
      const tx = db.transaction(DB_STORE, 'readwrite');
      tx.objectStore(DB_STORE).delete('current');
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export interface RecoveryOptions {
  serialize: () => string | null;
  restore: (drawingJson: string) => void;
  shouldRecover?: (record: RecoveryRecord) => boolean;
  onSaved?: (timestamp: number) => void;
}

export function initializeRecovery(options: RecoveryOptions) {
  let dirty = false;
  let pending: any = null;
  let started = false;
  let lastUserSave = Date.now();
  let lastAutosave = 0;

  const safeSerialize = (): string | null => {
    try {
      return options.serialize();
    } catch {
      return null;
    }
  };

  async function flush(): Promise<boolean> {
    const result = safeSerialize();
    if (!result) return false;
    const ok = await writeRecovery(result);
    if (ok) {
      lastAutosave = Date.now();
      options.onSaved?.(lastAutosave);
    }
    return ok;
  }

  const changed = () => {
    dirty = true;
    if (pending) clearTimeout(pending);
    pending = setTimeout(() => {
      void flush();
    }, 800);
  };

  const explicitSave = () => {
    dirty = false;
    lastUserSave = Date.now();
  };

  const onBeforeUnload = (e: BeforeUnloadEvent) => {
    if (!dirty) return;
    e.preventDefault();
    e.returnValue = '';
  };

  async function start() {
    if (started) return;
    started = true;
    window.addEventListener('beforeunload', onBeforeUnload);

    try {
      const previous = await readRecovery();
      if (previous?.drawing && previous.version === 1 && previous.updatedAt) {
        if (options.shouldRecover) {
          if (options.shouldRecover(previous)) {
            options.restore(previous.drawing);
            dirty = false;
          }
        } else {
          // Non-blocking recovery notification banner in console / UI
          const g = window as any;
          g.lastRecoveredRecord = previous;
          if (typeof g.offerRecoveryBanner === 'function') {
            g.offerRecoveryBanner(previous);
          }
        }
      }
    } catch {
      // Ignore IndexedDB unavailability
    }

    setInterval(() => {
      if (dirty) void flush();
    }, 60000);
  }

  return {
    start,
    changed,
    flush,
    explicitSave,
    readRecovery,
    clearRecovery,
    setDirty: (val: boolean) => {
      dirty = val;
    },
    getStatus: () => ({ dirty, lastUserSave, lastAutosave })
  };
}
