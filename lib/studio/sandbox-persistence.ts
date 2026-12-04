export type SandboxDraft = {
  tab: "script" | "panels" | "reader";
  script: string;
  layout: "single" | "two" | "three";
  bubbles: Array<{ id: string; text: string; x: number; y: number }>;
  canvas: Blob | null;
  updatedAt: number;
};

const DATABASE_NAME = "mangamanhwa-sandbox";
const STORE_NAME = "drafts";
const DRAFT_ID = "local";

type LegacyDraft = {
  script?: unknown;
  layout?: unknown;
  canvas?: unknown;
  bubbles?: unknown;
};

function isBubble(value: unknown): value is SandboxDraft["bubbles"][number] {
  if (!value || typeof value !== "object") return false;
  const bubble = value as Record<string, unknown>;
  return typeof bubble.id === "string"
    && typeof bubble.text === "string"
    && typeof bubble.x === "number"
    && typeof bubble.y === "number";
}

function readLegacyDraftWhenIdle(): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const read = () => {
      try {
        resolve(window.localStorage.getItem("studio-sandbox-draft"));
      } catch (error) {
        reject(error);
      }
    };
    if (typeof window.requestIdleCallback === "function") {
      window.requestIdleCallback(read, { timeout: 2000 });
    } else {
      window.setTimeout(read, 0);
    }
  });
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB is unavailable in this browser."));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open local sandbox storage."));
  });
}

export async function loadSandboxDraft(): Promise<SandboxDraft | undefined> {
  const database = await openDatabase();
  let draft: SandboxDraft | undefined;
  try {
    draft = await new Promise<SandboxDraft | undefined>((resolve, reject) => {
      const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(DRAFT_ID);
      request.onsuccess = () => resolve(request.result as SandboxDraft | undefined);
      request.onerror = () => reject(request.error ?? new Error("Could not read the local sandbox draft."));
    });
  } finally {
    database.close();
  }
  if (draft) return draft;

  const legacyValue = await readLegacyDraftWhenIdle();
  const legacyScript = window.localStorage.getItem("studio-sandbox-script");
  if (!legacyValue) {
    if (!legacyScript) return undefined;
    const migrated: SandboxDraft = {
      tab: "script",
      script: legacyScript,
      layout: "three",
      bubbles: [],
      canvas: null,
      updatedAt: Date.now(),
    };
    await saveSandboxDraft(migrated);
    window.localStorage.removeItem("studio-sandbox-script");
    return migrated;
  }

  const legacy = JSON.parse(legacyValue) as LegacyDraft;
  const migrated: SandboxDraft = {
    tab: "script",
    script: typeof legacy.script === "string" ? legacy.script : legacyScript ?? "",
    layout: legacy.layout === "single" || legacy.layout === "two" || legacy.layout === "three" ? legacy.layout : "three",
    bubbles: Array.isArray(legacy.bubbles) ? legacy.bubbles.filter(isBubble) : [],
    canvas: typeof legacy.canvas === "string" && legacy.canvas.startsWith("data:image/")
      ? await fetch(legacy.canvas).then((response) => {
      if (!response.ok) throw new Error("The previous sandbox canvas could not be migrated.");
      return response.blob();
    }) : null,
    updatedAt: Date.now(),
  };
  await saveSandboxDraft(migrated);
  window.localStorage.removeItem("studio-sandbox-draft");
  window.localStorage.removeItem("studio-sandbox-script");
  return migrated;
}

export async function saveSandboxDraft(draft: SandboxDraft): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      const request = store.get(DRAFT_ID);
      request.onsuccess = () => {
        const current = request.result as SandboxDraft | undefined;
        if (!current || current.updatedAt <= draft.updatedAt) store.put(draft, DRAFT_ID);
      };
      request.onerror = () => reject(request.error ?? new Error("Could not check the current sandbox draft."));
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not save the local sandbox draft."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Local sandbox save was aborted."));
    });
  } finally {
    database.close();
  }
}
