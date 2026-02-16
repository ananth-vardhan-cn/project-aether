import "server-only";

type CacheEntry<T> = {
  value?: T;
  expiresAt: number;
  updatedAt: number;
  inflight?: Promise<T>;
};

type LoadOptions<T> = {
  key: string;
  loader: () => Promise<T>;
  ttlMs?: number;
  forceRefresh?: boolean;
};

type LoadResult<T> = {
  value: T;
  cacheHit: boolean;
  deduped: boolean;
};

const DEFAULT_TTL_MS = 5_000;
const MAX_ENTRIES = 300;
const cache = new Map<string, CacheEntry<unknown>>();

function nowMs() {
  return Date.now();
}

function pruneCache(now: number) {
  for (const [key, entry] of cache.entries()) {
    if (!entry.inflight && entry.expiresAt <= now) {
      cache.delete(key);
    }
  }

  if (cache.size <= MAX_ENTRIES) return;
  const candidates = [...cache.entries()]
    .filter(([, entry]) => !entry.inflight)
    .sort((a, b) => a[1].updatedAt - b[1].updatedAt);

  const overflow = cache.size - MAX_ENTRIES;
  for (let i = 0; i < overflow && i < candidates.length; i += 1) {
    cache.delete(candidates[i][0]);
  }
}

export async function loadWithServerQueryCache<T>(options: LoadOptions<T>): Promise<LoadResult<T>> {
  const key = String(options.key || "").trim();
  if (!key) {
    return { value: await options.loader(), cacheHit: false, deduped: false };
  }

  const ttlMs = Math.max(0, Number(options.ttlMs ?? DEFAULT_TTL_MS));
  const forceRefresh = Boolean(options.forceRefresh);
  const now = nowMs();
  pruneCache(now);

  const existing = cache.get(key) as CacheEntry<T> | undefined;
  if (!forceRefresh && existing?.value !== undefined && existing.expiresAt > now) {
    existing.updatedAt = now;
    cache.set(key, existing);
    return { value: existing.value, cacheHit: true, deduped: false };
  }

  if (!forceRefresh && existing?.inflight) {
    const value = await existing.inflight;
    return { value, cacheHit: false, deduped: true };
  }

  const promise = options.loader();
  cache.set(key, {
    value: existing?.value,
    expiresAt: now + ttlMs,
    updatedAt: now,
    inflight: promise,
  });

  try {
    const value = await promise;
    cache.set(key, {
      value,
      expiresAt: nowMs() + ttlMs,
      updatedAt: nowMs(),
    });
    return { value, cacheHit: false, deduped: false };
  } catch (error) {
    if (existing?.value !== undefined) {
      cache.set(key, existing);
    } else {
      cache.delete(key);
    }
    throw error;
  }
}

export function invalidateServerQueryCacheByPrefix(prefix: string) {
  const normalized = String(prefix || "");
  if (!normalized) return;
  for (const key of cache.keys()) {
    if (key.startsWith(normalized)) {
      cache.delete(key);
    }
  }
}
