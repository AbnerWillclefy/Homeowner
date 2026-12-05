/** The signed-in person's tokens. Kept in this origin's localStorage only, so environments never share a session. */
export interface Session {
  idToken: string;
  refreshToken: string;
  /** When the ID token expires, in epoch milliseconds. */
  expiresAt: number;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface SessionStore {
  load(): Session | null;
  save(session: Session): void;
  /** Sign-out and "the server turned the session down" both end here. */
  clear(): void;
  /** For useSyncExternalStore. Returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
}

function isSession(value: unknown): value is Session {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.idToken === "string" && typeof v.refreshToken === "string" && typeof v.expiresAt === "number";
}

/** `key` is the app's own, so apps on one origin never share a session. */
export function createSessionStore(storage: StorageLike, key: string): SessionStore {
  const listeners = new Set<() => void>();
  // The same object until something changes, which useSyncExternalStore needs.
  let cached: Session | null | undefined;

  function read(): Session | null {
    try {
      const raw = storage.getItem(key);
      if (raw === null) return null;
      const parsed: unknown = JSON.parse(raw);
      return isSession(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  function set(next: Session | null) {
    cached = next;
    listeners.forEach((listener) => listener());
  }

  return {
    load() {
      cached ??= read();
      return cached;
    },
    save(session) {
      try {
        storage.setItem(key, JSON.stringify(session));
      } catch {
        // Storage blocked: the session lasts until reload.
      }
      set(session);
    },
    clear() {
      try {
        storage.removeItem(key);
      } catch {
        // Nothing stored that we could remove.
      }
      set(null);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** localStorage is looked up on use, so importing this never touches storage. */
export const browserStorage: StorageLike = {
  getItem: (key) => globalThis.localStorage.getItem(key),
  setItem: (key, value) => globalThis.localStorage.setItem(key, value),
  removeItem: (key) => globalThis.localStorage.removeItem(key),
};
