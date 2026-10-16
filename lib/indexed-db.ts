/**
 * Low-level IndexedDB utility for Ego PFM client data persistence.
 */

export const DB_NAME = "ego-pfm-db";
export const DB_VERSION = 1;

export const STORES = {
  ACCOUNTS: "accounts",
  TRANSACTIONS: "transactions",
  STATS: "stats",
  KEY_VALUE: "key_value",
} as const;

export type StoreName = typeof STORES[keyof typeof STORES];

let dbInstance: IDBDatabase | null = null;
let dbPromise: Promise<IDBDatabase> | null = null;

/**
 * Checks if IndexedDB is supported in the current environment.
 */
export function isIndexedDbSupported(): boolean {
  return typeof window !== "undefined" && "indexedDB" in window && window.indexedDB !== null;
}

/**
 * Opens or retrieves the active IndexedDB connection.
 */
export async function openDb(): Promise<IDBDatabase> {
  if (dbInstance) {
    return dbInstance;
  }

  if (dbPromise) {
    return dbPromise;
  }

  if (!isIndexedDbSupported()) {
    throw new Error("IndexedDB is not supported in this environment");
  }

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;

      // Accounts store
      if (!db.objectStoreNames.contains(STORES.ACCOUNTS)) {
        const store = db.createObjectStore(STORES.ACCOUNTS, { keyPath: "id" });
        store.createIndex("type", "type", { unique: false });
      }

      // Transactions store
      if (!db.objectStoreNames.contains(STORES.TRANSACTIONS)) {
        const store = db.createObjectStore(STORES.TRANSACTIONS, { keyPath: "id" });
        store.createIndex("account_id", "account_id", { unique: false });
        store.createIndex("date", "date", { unique: false });
      }

      // Stats store (cached financial snapshots by filter key)
      if (!db.objectStoreNames.contains(STORES.STATS)) {
        db.createObjectStore(STORES.STATS, { keyPath: "key" });
      }

      // Key-Value store
      if (!db.objectStoreNames.contains(STORES.KEY_VALUE)) {
        db.createObjectStore(STORES.KEY_VALUE, { keyPath: "key" });
      }
    };

    request.onsuccess = () => {
      dbInstance = request.result;
      dbInstance.onclose = () => {
        dbInstance = null;
        dbPromise = null;
      };
      resolve(dbInstance);
    };

    request.onerror = () => {
      dbPromise = null;
      reject(request.error || new Error("Failed to open IndexedDB"));
    };
  });

  return dbPromise;
}

/**
 * Closes the active database connection (useful for testing).
 */
export function closeDb(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
  dbPromise = null;
}

/**
 * Retrieves a single item by key.
 */
export async function getItem<T>(storeName: StoreName, key: IDBValidKey): Promise<T | null> {
  const db = await openDb();
  return new Promise<T | null>((resolve, reject) => {
    const transaction = db.transaction(storeName, "readonly");
    const store = transaction.objectStore(storeName);
    const request = store.get(key);

    request.onsuccess = () => {
      resolve(request.result !== undefined ? (request.result as T) : null);
    };
    request.onerror = () => reject(request.error);
  });
}

/**
 * Retrieves all items in a store.
 */
export async function getAllItems<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDb();
  return new Promise<T[]>((resolve, reject) => {
    const transaction = db.transaction(storeName, "readonly");
    const store = transaction.objectStore(storeName);
    const request = store.getAll();

    request.onsuccess = () => resolve((request.result as T[]) || []);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Retrieves items matching an index query.
 */
export async function getAllByIndex<T>(
  storeName: StoreName,
  indexName: string,
  query: IDBValidKey | IDBKeyRange,
): Promise<T[]> {
  const db = await openDb();
  return new Promise<T[]>((resolve, reject) => {
    const transaction = db.transaction(storeName, "readonly");
    const store = transaction.objectStore(storeName);
    const index = store.index(indexName);
    const request = index.getAll(query);

    request.onsuccess = () => resolve((request.result as T[]) || []);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Inserts or updates an item in a store.
 */
export async function putItem<T>(storeName: StoreName, value: T): Promise<void> {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite");
    const store = transaction.objectStore(storeName);
    const request = store.put(value);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

/**
 * Inserts or updates multiple items in a single readwrite transaction.
 */
export async function putManyItems<T>(storeName: StoreName, values: T[]): Promise<void> {
  if (values.length === 0) return;
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite");
    const store = transaction.objectStore(storeName);

    for (const val of values) {
      store.put(val);
    }

    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error || new Error("Transaction aborted"));
  });
}

/**
 * Deletes an item by key.
 */
export async function deleteItem(storeName: StoreName, key: IDBValidKey): Promise<void> {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite");
    const store = transaction.objectStore(storeName);
    const request = store.delete(key);

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

/**
 * Deletes items in a store whose key starts with the given prefix.
 */
export async function deleteByPrefix(storeName: StoreName, prefix: string): Promise<void> {
  const allItems = await getAllItems<any>(storeName);
  const matchingKeys: IDBValidKey[] = [];
  for (const item of allItems) {
    let key: string | null = null;
    if (typeof item === "object" && item !== null) {
      if ("key" in item && typeof item.key === "string") {
        key = item.key;
      } else if ("id" in item && typeof item.id === "string") {
        key = item.id;
      }
    }
    if (key && key.startsWith(prefix)) {
      matchingKeys.push(key);
    }
  }

  for (const key of matchingKeys) {
    await deleteItem(storeName, key);
  }
}

/**
 * Clears all items in an object store.
 */
export async function clearStore(storeName: StoreName): Promise<void> {
  const db = await openDb();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(storeName, "readwrite");
    const store = transaction.objectStore(storeName);
    const request = store.clear();

    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
  });
}

