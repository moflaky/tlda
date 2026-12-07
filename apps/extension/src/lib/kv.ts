/** Tiny async key-value surface so storage-backed logic is testable without chrome.*. */
export interface Kv {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
}

function fromArea(area: () => chrome.storage.StorageArea): Kv {
  return {
    async get<T>(key: string) {
      return (await area().get(key))[key] as T | undefined;
    },
    async set(key, value) {
      await area().set({ [key]: value });
    },
  };
}

export const localKv: Kv = fromArea(() => chrome.storage.local);
export const sessionKv: Kv = fromArea(() => chrome.storage.session);

export function memoryKv(): Kv {
  const m = new Map<string, unknown>();
  return {
    get: <T>(k: string) => Promise.resolve(m.get(k) as T | undefined),
    set: (k, v) => {
      m.set(k, v);
      return Promise.resolve();
    },
  };
}
