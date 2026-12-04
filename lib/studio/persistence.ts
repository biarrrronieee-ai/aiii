import type { StudioDocument } from "./model";

const DATABASE_NAME = "mangamanhwa-studio";
const DATABASE_VERSION = 1;
const DOCUMENT_STORE = "documents";
const ASSET_STORE = "assets";

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB is unavailable in this browser."));
  }

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(DOCUMENT_STORE)) {
        database.createObjectStore(DOCUMENT_STORE, { keyPath: "id" });
      }
      if (!database.objectStoreNames.contains(ASSET_STORE)) {
        database.createObjectStore(ASSET_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open the local studio database."));
    request.onblocked = () => reject(new Error("Close other studio tabs to upgrade local storage."));
  });
}

export async function saveStudioDocument(document: StudioDocument): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(DOCUMENT_STORE, "readwrite");
      transaction.objectStore(DOCUMENT_STORE).put(document);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not save this page locally."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Local page save was aborted."));
    });
  } finally {
    database.close();
  }
}

export async function loadStudioDocument(id: string): Promise<StudioDocument | undefined> {
  const database = await openDatabase();
  try {
    return await new Promise<StudioDocument | undefined>((resolve, reject) => {
      const request = database.transaction(DOCUMENT_STORE, "readonly").objectStore(DOCUMENT_STORE).get(id);
      request.onsuccess = () => resolve(request.result as StudioDocument | undefined);
      request.onerror = () => reject(request.error ?? new Error("Could not read the local page."));
    });
  } finally {
    database.close();
  }
}

export async function saveStudioAsset(id: string, asset: Blob): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(ASSET_STORE, "readwrite");
      transaction.objectStore(ASSET_STORE).put(asset, id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not save the imported asset."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Local asset save was aborted."));
    });
  } finally {
    database.close();
  }
}

export async function loadStudioAsset(id: string): Promise<Blob | undefined> {
  const database = await openDatabase();
  try {
    return await new Promise<Blob | undefined>((resolve, reject) => {
      const request = database.transaction(ASSET_STORE, "readonly").objectStore(ASSET_STORE).get(id);
      request.onsuccess = () => resolve(request.result as Blob | undefined);
      request.onerror = () => reject(request.error ?? new Error("Could not read the imported asset."));
    });
  } finally {
    database.close();
  }
}
