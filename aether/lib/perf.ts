type PerfMeta = Record<string, unknown>;

type PerfSpanRecord = {
    name: string;
    startedAt: number;
    ended: boolean;
    meta?: PerfMeta;
};

const spans = new Map<string, PerfSpanRecord>();

function nowMs() {
    return (typeof performance !== 'undefined' && typeof performance.now === 'function')
        ? performance.now()
        : Date.now();
}

function isPerfEnabled() {
    if (typeof window === 'undefined') return false;
    if (process.env.NODE_ENV !== 'production') return true;
    try {
        return window.localStorage.getItem('aether:perf') === '1';
    } catch {
        return false;
    }
}

function emitPerfEvent(payload: {
    id: string;
    name: string;
    durationMs: number;
    startedAt: number;
    endedAt: number;
    meta?: PerfMeta;
}) {
    if (!isPerfEnabled()) return;
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('aether:perf', { detail: payload }));
    }
    if (typeof console !== 'undefined' && typeof console.debug === 'function') {
        const suffix = payload.meta ? ` ${JSON.stringify(payload.meta)}` : '';
        console.debug(`[perf] ${payload.name} ${payload.durationMs.toFixed(1)}ms${suffix}`);
    }
}

function buildSpanId(name: string) {
    const rand = Math.random().toString(36).slice(2, 9);
    return `${name}:${Date.now()}:${rand}`;
}

export type PerfSpanHandle = {
    id: string;
    end: (extraMeta?: PerfMeta) => void;
};

export function startPerfSpan(name: string, meta?: PerfMeta): PerfSpanHandle {
    const id = buildSpanId(name);
    const startedAt = nowMs();
    spans.set(id, { name, startedAt, ended: false, meta });
    return {
        id,
        end: (extraMeta?: PerfMeta) => {
            const span = spans.get(id);
            if (!span || span.ended) return;
            span.ended = true;
            spans.set(id, span);
            const endedAt = nowMs();
            const durationMs = Math.max(0, endedAt - span.startedAt);
            emitPerfEvent({
                id,
                name: span.name,
                durationMs,
                startedAt: span.startedAt,
                endedAt,
                meta: { ...(span.meta || {}), ...(extraMeta || {}) },
            });
            spans.delete(id);
        },
    };
}

export function timeToNextPaint(name: string, meta?: PerfMeta, frames = 1): PerfSpanHandle {
    const span = startPerfSpan(name, meta);
    if (typeof window === 'undefined') {
        span.end({ mode: 'no-window' });
        return span;
    }

    const totalFrames = Math.max(1, Math.floor(frames));
    let remaining = totalFrames;
    const tick = () => {
        remaining -= 1;
        if (remaining <= 0) {
            span.end({ frames: totalFrames });
            return;
        }
        window.requestAnimationFrame(tick);
    };
    window.requestAnimationFrame(tick);
    return span;
}

export async function withPerfSpan<T>(
    name: string,
    fn: () => Promise<T>,
    meta?: PerfMeta
): Promise<T> {
    const span = startPerfSpan(name, meta);
    try {
        return await fn();
    } finally {
        span.end();
    }
}

