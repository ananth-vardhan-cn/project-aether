import path from "path";

export type MemoryBlobCacheEntry = {
  body: Blob;
  contentType: string;
  expiresAt: number;
};

export function getFromMemoryBlobCache(
  memoryCache: Map<string, MemoryBlobCacheEntry>,
  key: string
) {
  const hit = memoryCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return hit;
}

export function setInMemoryBlobCache(
  memoryCache: Map<string, MemoryBlobCacheEntry>,
  key: string,
  entry: Omit<MemoryBlobCacheEntry, "expiresAt">,
  ttlMs: number,
  maxEntries: number
) {
  if (memoryCache.size >= maxEntries) {
    const firstKey = memoryCache.keys().next().value as string | undefined;
    if (firstKey) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, { ...entry, expiresAt: Date.now() + ttlMs });
}

export function contentTypeFromPath(
  filePath: string,
  byExtension: Readonly<Record<string, string>>,
  fallback = "application/octet-stream"
) {
  const ext = path.extname(filePath).toLowerCase();
  return byExtension[ext] || fallback;
}
