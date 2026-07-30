import type { Draft } from './types';

/**
 * Captures and recordings are handed between contexts (service worker ->
 * editor tab, offscreen document -> editor tab) through IndexedDB rather than
 * through runtime messages.
 *
 * Two reasons: a 20 MB full-page PNG or a 200 MB screen recording is far past
 * what message passing handles gracefully, and IndexedDB survives the service
 * worker being torn down mid-flight (ADR-0003 §1).
 *
 * This is scratch space, not a library — ADR-0004 is explicit that finished
 * files live on the user's disk, not in extension storage. `pruneDrafts` keeps
 * it that way.
 */

const DB_NAME = 'capture-drafts';
const DB_VERSION = 1;
const STORE = 'drafts';

/** Drafts older than this are assumed abandoned and swept on startup. */
export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt');
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open draft database'));
  });
}

/**
 * Opens a transaction, lets `run` queue work on the store, and resolves with
 * whatever `run` returns once the transaction *commits*. Resolving on commit
 * rather than on request success guarantees a write is durable before another
 * context reads it.
 */
async function transact<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => () => T,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      let readResult: () => T;
      try {
        readResult = run(tx.objectStore(STORE));
      } catch (cause) {
        tx.abort();
        reject(cause);
        return;
      }
      tx.oncomplete = () => resolve(readResult());
      tx.onerror = () => reject(tx.error ?? new Error('Draft transaction failed'));
      tx.onabort = () => reject(tx.error ?? new Error('Draft transaction aborted'));
    });
  } finally {
    db.close();
  }
}

export function putDraft(draft: Draft): Promise<void> {
  return transact('readwrite', (store) => {
    store.put(draft);
    return () => undefined;
  });
}

export function getDraft(id: string): Promise<Draft | undefined> {
  return transact('readonly', (store) => {
    const request = store.get(id) as IDBRequest<Draft | undefined>;
    return () => request.result;
  });
}

export function deleteDraft(id: string): Promise<void> {
  return transact('readwrite', (store) => {
    store.delete(id);
    return () => undefined;
  });
}

/** Deletes drafts older than `maxAgeMs`. Resolves with how many were removed. */
export function pruneDrafts(maxAgeMs: number = DRAFT_TTL_MS): Promise<number> {
  const cutoff = Date.now() - maxAgeMs;
  return transact('readwrite', (store) => {
    let removed = 0;
    const request = store.index('createdAt').openCursor(IDBKeyRange.upperBound(cutoff));
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      cursor.delete();
      removed += 1;
      cursor.continue();
    };
    // Read lazily: the count is only final once the cursor has walked the range,
    // which is exactly when the transaction commits.
    return () => removed;
  });
}

/**
 * Random id for a draft. `crypto.randomUUID` is available in every context we
 * run in (service worker, offscreen document and extension pages).
 */
export function newDraftId(): string {
  return crypto.randomUUID();
}
