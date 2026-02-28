export type StoredImageUpload = {
  id: string;
  title: string;
  description?: string;
  createdAt: string;
  popularity: number;
  width?: number;
  height?: number;
  ratio: "portrait" | "landscape" | "square";
  blob: Blob;
};

const DB_NAME = "marketplace-ui";
const DB_VERSION = 1;
const STORE = "image_uploads";

const isIndexedDbAvailable = () =>
  typeof indexedDB !== "undefined" && typeof window !== "undefined";

const openDb = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error("IndexedDB is not available."));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (db.objectStoreNames.contains(STORE)) return;
      db.createObjectStore(STORE, { keyPath: "id" });
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB open failed."));
  });

const requestToPromise = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed."));
  });

export async function listStoredImageUploads(): Promise<StoredImageUpload[]> {
  const db = await openDb();
  try {
    const transaction = db.transaction(STORE, "readonly");
    const store = transaction.objectStore(STORE);
    const all = await requestToPromise(store.getAll());
    return (all as StoredImageUpload[]) ?? [];
  } finally {
    db.close();
  }
}

export async function putStoredImageUpload(upload: StoredImageUpload): Promise<void> {
  const db = await openDb();
  try {
    const transaction = db.transaction(STORE, "readwrite");
    const store = transaction.objectStore(STORE);
    await requestToPromise(store.put(upload));
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () =>
        reject(transaction.error ?? new Error("IndexedDB transaction failed."));
      transaction.onabort = () =>
        reject(transaction.error ?? new Error("IndexedDB transaction aborted."));
    });
  } finally {
    db.close();
  }
}

