import "server-only";

type PerfSpan = {
  name: string;
  durationMs: number;
};

function nowMs() {
  if (typeof performance !== "undefined" && typeof performance.now === "function") {
    return performance.now();
  }
  return Date.now();
}

function clampDuration(value: number) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, value);
}

function normalizeSpanName(name: string) {
  const cleaned = String(name || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return cleaned || "step";
}

function perfEnabled() {
  if (process.env.AETHER_API_PERF === "1") return true;
  if (process.env.AETHER_API_PERF === "0") return false;
  return process.env.NODE_ENV !== "production";
}

function buildServerTimingHeader(spans: PerfSpan[], totalMs: number) {
  const all = [...spans, { name: "total", durationMs: totalMs }];
  return all
    .slice(0, 16)
    .map((span) => `${normalizeSpanName(span.name)};dur=${span.durationMs.toFixed(1)}`)
    .join(", ");
}

export function startApiPerf(routeName: string, request: Request) {
  const startedAt = nowMs();
  const spans: PerfSpan[] = [];
  const meta: Record<string, unknown> = {};
  const route = String(routeName || "").trim() || "api.unknown";
  const method = String(request.method || "GET").toUpperCase();
  const path = (() => {
    try {
      return new URL(request.url).pathname;
    } catch {
      return request.url || "";
    }
  })();

  const addSpan = (name: string, durationMs: number) => {
    spans.push({
      name: normalizeSpanName(name),
      durationMs: clampDuration(durationMs),
    });
  };

  const mark = (name: string, started: number) => {
    addSpan(name, nowMs() - started);
  };

  const measure = async <T>(name: string, fn: () => PromiseLike<T>) => {
    const started = nowMs();
    try {
      return await fn();
    } finally {
      mark(name, started);
    }
  };

  const setMeta = (key: string, value: unknown) => {
    if (!key) return;
    meta[key] = value;
  };

  const finalize = <T extends Response>(response: T) => {
    const totalMs = clampDuration(nowMs() - startedAt);
    response.headers.set("Server-Timing", buildServerTimingHeader(spans, totalMs));
    response.headers.set("X-Aether-Perf-Route", route);

    if (perfEnabled()) {
      try {
        console.info(
          "[api-perf]",
          JSON.stringify({
            route,
            method,
            path,
            status: response.status,
            totalMs: Number(totalMs.toFixed(1)),
            spans: spans.map((span) => ({
              name: span.name,
              durationMs: Number(span.durationMs.toFixed(1)),
            })),
            meta,
          })
        );
      } catch {
        // best effort diagnostics only
      }
    }

    return response;
  };

  return {
    mark,
    measure,
    setMeta,
    finalize,
  };
}
