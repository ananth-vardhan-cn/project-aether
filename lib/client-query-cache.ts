type CacheEntry<T> = {
  value?: T;
  expiresAt: number;
  updatedAt: number;
  inflight?: Promise<T>;
};

type LoadOptions<T> = {
  key: string;
  ttlMs?: number;
  loader: () => Promise<T>;
  forceRefresh?: boolean;
  shouldCacheValue?: (value: T) => boolean;
};

const DEFAULT_TTL_MS = 20_000;
const MAX_ENTRIES = 300;
const memoryCache = new Map<string, CacheEntry<unknown>>();

function isBrowser() {
  return typeof window !== "undefined";
}

function pruneCache(now: number) {
  for (const [key, entry] of memoryCache.entries()) {
    if (!entry.inflight && entry.expiresAt <= now) {
      memoryCache.delete(key);
    }
  }
  if (memoryCache.size <= MAX_ENTRIES) return;
  const entries = Array.from(memoryCache.entries()).sort((a, b) => a[1].updatedAt - b[1].updatedAt);
  const overflow = memoryCache.size - MAX_ENTRIES;
  for (let index = 0; index < overflow; index += 1) {
    const [key, entry] = entries[index];
    if (!entry.inflight) {
      memoryCache.delete(key);
    }
  }
}

export async function loadWithClientQueryCache<T>({
  key,
  ttlMs = DEFAULT_TTL_MS,
  loader,
  forceRefresh = false,
  shouldCacheValue,
}: LoadOptions<T>): Promise<T> {
  if (!isBrowser()) {
    return loader();
  }

  const now = Date.now();
  pruneCache(now);
  const existing = memoryCache.get(key) as CacheEntry<T> | undefined;

  if (!forceRefresh && existing) {
    if (existing.inflight) return existing.inflight;
    if (existing.value !== undefined && existing.expiresAt > now) {
      return existing.value;
    }
  }

  const promise = loader()
    .then((value) => {
      if (shouldCacheValue && !shouldCacheValue(value)) {
        memoryCache.delete(key);
        return value;
      }
      memoryCache.set(key, {
        value,
        expiresAt: Date.now() + Math.max(1_000, ttlMs),
        updatedAt: Date.now(),
      });
      return value;
    })
    .catch((error) => {
      const current = memoryCache.get(key) as CacheEntry<T> | undefined;
      if (current?.inflight) {
        memoryCache.delete(key);
      }
      throw error;
    });

  memoryCache.set(key, {
    value: existing?.value,
    expiresAt: now + Math.max(1_000, ttlMs),
    updatedAt: now,
    inflight: promise,
  });

  return promise;
}

export function invalidateClientQueryCache(key: string) {
  memoryCache.delete(key);
}

export function invalidateClientQueryCacheByPrefix(prefix: string) {
  for (const key of memoryCache.keys()) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
}
