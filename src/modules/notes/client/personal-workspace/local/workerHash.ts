import { computeSha256 } from '@/src/modules/notes/shared/personal-workspace/serialization';

const WORKER_THRESHOLD_BYTES = 32 * 1024;

let workerInstance: Worker | null = null;
let workerFailed = false;
let nextId = 1;
const pending = new Map<number, { resolve: (hash: string) => void; reject: (err: unknown) => void }>();

const WORKER_SOURCE = `
self.onmessage = async (event) => {
  const { id, input } = event.data;
  try {
    const bytes = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    self.postMessage({ id, hex });
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
`;

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function getWorker(): Worker | null {
  if (workerFailed) return null;
  if (workerInstance) return workerInstance;
  if (
    typeof Worker === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return null;
  }

  try {
    const blob = new Blob([WORKER_SOURCE], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    URL.revokeObjectURL(url);

    worker.onmessage = (event: MessageEvent<{ id: number; hex?: string; error?: string }>) => {
      const entry = pending.get(event.data.id);
      if (!entry) return;
      pending.delete(event.data.id);
      if (event.data.hex) entry.resolve(event.data.hex);
      else entry.reject(new Error(event.data.error ?? 'Worker hashing failed'));
    };

    worker.onerror = () => {
      workerFailed = true;
      workerInstance = null;
      for (const [id, entry] of pending.entries()) {
        pending.delete(id);
        entry.reject(new Error('SHA-256 worker error'));
      }
    };

    workerInstance = worker;
    return worker;
  } catch {
    workerFailed = true;
    return null;
  }
}

/**
 * Computes lowercase hex SHA-256 asynchronously.
 * Offloads payloads >= 32 KB to a lazy inline Blob Worker when available,
 * falling back to WebCrypto `crypto.subtle.digest` or synchronous `computeSha256`.
 */
export async function sha256Async(input: string): Promise<string> {
  if (input.length >= WORKER_THRESHOLD_BYTES) {
    const worker = getWorker();
    if (worker) {
      try {
        return await new Promise<string>((resolve, reject) => {
          const id = nextId++;
          pending.set(id, { resolve, reject });
          worker.postMessage({ id, input });
        });
      } catch {
        // Fall through to subtle/sync fallback.
      }
    }
  }

  if (typeof crypto !== 'undefined' && crypto.subtle && typeof crypto.subtle.digest === 'function') {
    try {
      const bytes = new TextEncoder().encode(input);
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return toHex(digest);
    } catch {
      // Fall through to synchronous SHA-256.
    }
  }

  return computeSha256(input);
}
