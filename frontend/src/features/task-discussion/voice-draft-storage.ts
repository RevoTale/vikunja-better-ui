export type VoiceChunk = {
  scope: string;
  id: string;
  sequence: number;
  sampleRate: number;
  pcm: ArrayBuffer;
};

const store = "chunks";

function openDrafts() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("better-vikunja-voice", 1);
    request.onupgradeneeded = () => {
      request.result
        .createObjectStore(store, { keyPath: ["scope", "id", "sequence"] })
        .createIndex("scope", "scope");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withChunks<T>(
  mode: IDBTransactionMode,
  action: (items: IDBObjectStore) => IDBRequest<T> | undefined,
) {
  const db = await openDrafts();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const transaction = db.transaction(store, mode);
      const request = action(transaction.objectStore(store));
      transaction.oncomplete = () => resolve(request?.result);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export function checkpointVoice(chunk: VoiceChunk) {
  return withChunks("readwrite", (items) => items.put(chunk));
}

export async function recoverVoice(scope: string): Promise<VoiceChunk[][]> {
  const chunks =
    (await withChunks<VoiceChunk[]>("readonly", (items) => items.index("scope").getAll(scope))) ??
    [];
  const drafts = new Map<string, VoiceChunk[]>();
  for (const chunk of chunks) {
    const recording = drafts.get(chunk.id);
    if (recording) recording.push(chunk);
    else drafts.set(chunk.id, [chunk]);
  }
  return [...drafts.values()];
}

export function discardVoice(scope: string, id: string) {
  return withChunks("readwrite", (items) =>
    items.delete(IDBKeyRange.bound([scope, id, 0], [scope, id, Number.MAX_SAFE_INTEGER])),
  );
}
