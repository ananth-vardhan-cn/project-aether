'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Icons } from './ui/Icons';

type PerfEvent = {
    id: string;
    name: string;
    durationMs: number;
    startedAt: number;
    endedAt: number;
    meta?: Record<string, unknown>;
};

function isPerfOverlayEnabled() {
    if (typeof window === 'undefined') return false;
    try {
        const url = new URL(window.location.href);
        if (url.searchParams.get('perf') === '1') return true;
    } catch {
        // ignore
    }

    // In production, perf.ts uses this flag; keep overlay consistent.
    if (process.env.NODE_ENV === 'production') {
        try {
            return window.localStorage.getItem('aether:perf') === '1';
        } catch {
            return false;
        }
    }

    // In dev, only show when explicitly enabled to avoid UI noise.
    return false;
}

function roundMs(value: number) {
    if (!Number.isFinite(value)) return 0;
    return Math.max(0, Math.round(value));
}

function safeJson(value: unknown) {
    try {
        return JSON.stringify(value, null, 2);
    } catch {
        return 'null';
    }
}

export function PerfOverlay() {
    const [enabled, setEnabled] = useState(false);
    const [open, setOpen] = useState(true);
    const [events, setEvents] = useState<PerfEvent[]>([]);

    useEffect(() => {
        setEnabled(isPerfOverlayEnabled());
    }, []);

    useEffect(() => {
        if (!enabled) return;

        const onPerf = (event: Event) => {
            const detail = (event as CustomEvent).detail as PerfEvent | undefined;
            if (!detail || typeof detail !== 'object') return;
            if (typeof detail.name !== 'string') return;

            setEvents((prev) => {
                const next = [...prev, detail];
                return next.length > 200 ? next.slice(next.length - 200) : next;
            });
        };

        window.addEventListener('aether:perf', onPerf as EventListener);
        return () => window.removeEventListener('aether:perf', onPerf as EventListener);
    }, [enabled]);

    const summary = useMemo(() => {
        const buckets = new Map<string, number[]>();
        for (const e of events) {
            const list = buckets.get(e.name) || [];
            list.push(e.durationMs);
            buckets.set(e.name, list);
        }

        const rows = Array.from(buckets.entries()).map(([name, values]) => {
            const sorted = [...values].sort((a, b) => a - b);
            const p = (q: number) => {
                if (!sorted.length) return 0;
                const idx = Math.min(sorted.length - 1, Math.max(0, Math.floor(sorted.length * q)));
                return sorted[idx];
            };
            return {
                name,
                count: values.length,
                p50: p(0.5),
                p95: p(0.95),
                max: sorted[sorted.length - 1] ?? 0,
            };
        });

        rows.sort((a, b) => b.p95 - a.p95);
        return rows;
    }, [events]);

    if (!enabled) return null;

    const panelClass =
        'fixed bottom-3 right-3 z-[9999] w-[360px] max-w-[92vw] rounded-2xl border border-border bg-popover/95 text-popover-foreground shadow-2xl backdrop-blur-xl';

    return (
        <div className={panelClass} role="region" aria-label="Performance overlay">
            <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-border">
                <div className="flex items-center gap-2 min-w-0">
                    <Icons.Zap size={16} className="text-muted-foreground" />
                    <div className="text-xs font-semibold truncate">Perf</div>
                    <div className="text-[10px] text-muted-foreground tabular-nums">{events.length} events</div>
                </div>
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        onClick={() => setOpen((v) => !v)}
                        className="h-7 px-2 rounded-lg border border-border bg-card text-[11px] hover:bg-muted micro"
                    >
                        {open ? 'Hide' : 'Show'}
                    </button>
                    <button
                        type="button"
                        onClick={() => setEvents([])}
                        className="h-7 px-2 rounded-lg border border-border bg-card text-[11px] hover:bg-muted micro"
                    >
                        Clear
                    </button>
                </div>
            </div>

            {open ? (
                <div className="p-3 space-y-2">
                    <div className="text-[11px] text-muted-foreground">
                        Sorted by p95. Enable via <span className="font-mono">?perf=1</span>.
                    </div>
                    <div className="space-y-1">
                        {summary.length ? summary.slice(0, 8).map((row) => (
                            <div key={row.name} className="flex items-center justify-between gap-2 text-xs">
                                <div className="min-w-0">
                                    <div className="font-medium truncate">{row.name}</div>
                                    <div className="text-[10px] text-muted-foreground tabular-nums">
                                        n={row.count} p50={roundMs(row.p50)}ms p95={roundMs(row.p95)}ms max={roundMs(row.max)}ms
                                    </div>
                                </div>
                            </div>
                        )) : (
                            <div className="text-xs text-muted-foreground">No perf events yet.</div>
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => {
                            try {
                                void navigator.clipboard.writeText(safeJson(events));
                            } catch {
                                // ignore
                            }
                        }}
                        className="h-8 w-full rounded-xl border border-border bg-card text-xs hover:bg-muted micro"
                    >
                        Copy Raw Events
                    </button>
                </div>
            ) : null}
        </div>
    );
}
