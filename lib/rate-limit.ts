import 'server-only';

type RateLimitEntry = {
  count: number;
  resetAtMs: number;
};

type RateLimitOptions = {
  key: string;
  limit: number;
  windowMs: number;
};

type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

type RateLimitStore = Map<string, RateLimitEntry>;

const STORE_KEY = "__aether_rate_limit_store__";
const LAST_SWEEP_KEY = "__aether_rate_limit_last_sweep_ms__";
const SWEEP_INTERVAL_MS = 60_000;

function getStore(): RateLimitStore {
  const scope = globalThis as typeof globalThis & {
    [STORE_KEY]?: RateLimitStore;
  };
  if (!scope[STORE_KEY]) {
    scope[STORE_KEY] = new Map<string, RateLimitEntry>();
  }
  return scope[STORE_KEY]!;
}

function maybeSweepExpired(nowMs: number) {
  const scope = globalThis as typeof globalThis & {
    [LAST_SWEEP_KEY]?: number;
  };
  const lastSweep = Number(scope[LAST_SWEEP_KEY] || 0);
  if (nowMs - lastSweep < SWEEP_INTERVAL_MS) return;
  scope[LAST_SWEEP_KEY] = nowMs;

  const store = getStore();
  for (const [key, entry] of store.entries()) {
    if (entry.resetAtMs <= nowMs) {
      store.delete(key);
    }
  }
}

export function getClientIp(request: Request) {
  const forwardedFor = String(request.headers.get("x-forwarded-for") || "").trim();
  if (forwardedFor) {
    return forwardedFor.split(",")[0].trim() || "unknown";
  }
  const realIp = String(request.headers.get("x-real-ip") || "").trim();
  if (realIp) return realIp;
  return "unknown";
}

export function checkRateLimit(options: RateLimitOptions): RateLimitResult {
  const key = String(options.key || "").trim();
  const limit = Math.max(1, Number(options.limit || 0));
  const windowMs = Math.max(1_000, Number(options.windowMs || 0));
  const nowMs = Date.now();
  maybeSweepExpired(nowMs);

  const store = getStore();
  const existing = store.get(key);
  if (!existing || existing.resetAtMs <= nowMs) {
    store.set(key, {
      count: 1,
      resetAtMs: nowMs + windowMs,
    });
    return {
      allowed: true,
      remaining: Math.max(0, limit - 1),
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  existing.count += 1;
  store.set(key, existing);
  const remaining = Math.max(0, limit - existing.count);
  const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - nowMs) / 1000));

  return {
    allowed: existing.count <= limit,
    remaining,
    retryAfterSeconds,
  };
}
