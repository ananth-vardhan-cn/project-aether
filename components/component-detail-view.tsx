"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { ComponentDetail } from "@/lib/components-types";
import { buildComponentSrcDoc, type PreviewStage } from "@/lib/componentPreview";
import { useAuth } from "@/aether/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { EngagementMetrics } from "@/components/ui/engagement-metrics";
import { SegmentedControl } from "@/components/ui/segmented-control";

type ComponentDetailViewProps = {
  item: ComponentDetail;
};

export function ComponentDetailView({ item }: ComponentDetailViewProps) {
  const { session } = useAuth();
  const [stage, setStage] = useState<PreviewStage>("dark");
  const [activePane, setActivePane] = useState<"split" | "preview">(
    item.premium ? "preview" : "split"
  );
  const [code, setCode] = useState<string>(item.code || "");
  const [codeLoading, setCodeLoading] = useState(false);
  const [codeLocked, setCodeLocked] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  useEffect(() => {
    void fetch(`/api/components/${encodeURIComponent(item.slug)}/view`, {
      method: "POST",
      cache: "no-store",
      keepalive: true,
    }).catch(() => {});
  }, [item.slug]);

  const srcDoc = useMemo(
    () => buildComponentSrcDoc({ code, background: item.background, category: item.category, stage }),
    [code, item.background, item.category, stage]
  );
  const codeLines = useMemo(() => code.split("\n"), [code]);

  useEffect(() => {
    if (activePane !== "split") return;
    if (codeLocked) return;
    if (code.trim()) return;

    const controller = new AbortController();
    const run = async () => {
      setCodeLoading(true);
      setCodeError(null);
      try {
        const res = await fetch(`/api/components/${encodeURIComponent(item.slug)}`, {
          headers: session?.access_token
            ? { Authorization: `Bearer ${session.access_token}` }
            : undefined,
          cache: "no-store",
          signal: controller.signal,
        });
        const body = (await res.json().catch(() => null)) as null | { item?: ComponentDetail; error?: string };
        if (!res.ok) {
          if ([401, 402, 403].includes(res.status)) {
            setCodeLocked(true);
            return;
          }
          throw new Error(body?.error || "Unable to load code.");
        }
        const nextCode = body?.item?.code || "";
        setCode(nextCode);
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        setCodeError(err instanceof Error ? err.message : "Unable to load code.");
      } finally {
        if (!controller.signal.aborted) setCodeLoading(false);
      }
    };

    void run();
    return () => controller.abort();
  }, [activePane, code, codeLocked, item.slug, session?.access_token]);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      // ignore
    }
  };

  const downloadHtml = () => {
    // Best-effort analytics (only available when code is unlocked).
    void fetch(`/api/components/${encodeURIComponent(item.slug)}/download`, {
      method: "POST",
      headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : undefined,
      cache: "no-store",
      keepalive: true,
    }).catch(() => {});

    const blob = new Blob([srcDoc], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${item.slug}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const previewSrc = useMemo(() => {
    const params = new URLSearchParams();
    if (stage === "light") params.set("stage", "light");
    else params.set("stage", "dark");
    return `/api/components/${encodeURIComponent(item.slug)}/preview?${params.toString()}`;
  }, [item.slug, stage]);

  const isCodeLocked = codeLocked && !code.trim();
  const showCodeActions = activePane === "split" && !isCodeLocked && !codeLoading && code.trim().length > 0;

  return (
    <div className="rounded-2xl border border-border bg-card shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-border bg-card/80">
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/components" className="text-muted-foreground hover:text-foreground text-xs">
            Components
          </Link>
          <span className="text-muted-foreground text-xs">/</span>
          <span className="text-foreground text-sm font-semibold truncate">{item.title}</span>
        </div>
        <div className="flex items-center gap-2">
          <SegmentedControl
            value={activePane}
            onValueChange={setActivePane}
            options={[
              { value: "preview", label: "Preview" },
              { value: "split", label: "Code" },
            ]}
            buttonClassName="px-3 py-1.5 text-xs"
          />
          <SegmentedControl
            value={stage}
            onValueChange={setStage}
            options={[
              { value: "light", label: "Light" },
              { value: "dark", label: "Dark" },
            ]}
            buttonClassName="px-3 py-1.5 text-xs"
          />
          {showCodeActions ? (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={copyCode}
              >
                Copy
              </Button>
              <Button
                type="button"
                size="sm"
                className="rounded-full"
                onClick={downloadHtml}
              >
                Download HTML
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {activePane === "preview" ? (
        <div className="bg-[#0f0f12]">
          <div className="h-[70vh] w-full">
            <iframe
              title={`${item.title} preview`}
              src={previewSrc}
              sandbox="allow-scripts allow-forms allow-modals"
              className="h-full w-full border-0"
            />
          </div>
        </div>
      ) : (
        isCodeLocked ? (
          <div className="flex min-h-[70vh] items-center justify-center bg-[#0f0f12] p-6 text-center">
            <div className="w-full max-w-md rounded-2xl border border-white/10 bg-black/40 px-6 py-5 backdrop-blur">
              <div className="text-xs font-semibold tracking-wide text-white/70">PRO COMPONENT</div>
              <div className="mt-2 text-sm text-white/80">
                This is a premium component. Upgrade to Pro to view and edit the source code.
              </div>
              <Button
                type="button"
                className="mt-4 w-full rounded-full"
                onClick={() => (window.location.href = "/pricing")}
              >
                Upgrade to Pro
              </Button>
            </div>
          </div>
        ) : codeLoading ? (
          <div className="flex min-h-[70vh] items-center justify-center bg-[#0f0f12] p-6 text-center text-sm text-white/70">
            Loading code...
          </div>
        ) : codeError ? (
          <div className="flex min-h-[70vh] items-center justify-center bg-[#0f0f12] p-6 text-center text-sm text-white/70">
            {codeError}
          </div>
        ) : (
        <div className="grid gap-0 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <div className="border-r border-border bg-[#1a1a1a]">
            <div className="max-h-[70vh] overflow-auto px-4 py-4 text-xs text-white/80">
              <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-4">
                <div className="select-none text-right text-white/30">
                  {codeLines.map((_, index) => (
                    <div key={`line-${index}`}>{index + 1}</div>
                  ))}
                </div>
                <pre className="whitespace-pre-wrap font-mono">
                  <code>{code}</code>
                </pre>
              </div>
            </div>
          </div>

          <div className="bg-[#0f0f12]">
            <div className="h-[70vh] w-full">
              <iframe
                title={`${item.title} preview`}
                src={previewSrc}
                sandbox="allow-scripts allow-forms allow-modals"
                className="h-full w-full border-0"
              />
            </div>
          </div>
        </div>
        )
      )}

      <div className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-2">
          {item.description ? <span>{item.description}</span> : null}
          {item.description ? <span className="opacity-40">•</span> : null}
          <span>Updated {formatDate(item.updatedAt)}</span>
          {typeof item.viewsCount === "number" || typeof item.downloadsCount === "number" ? (
            <>
              <span className="opacity-40">•</span>
              <EngagementMetrics
                views={item.viewsCount}
                downloads={item.downloadsCount}
                showZero
              />
            </>
          ) : null}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <span className="rounded-full bg-muted px-2 py-1 text-[10px] text-muted-foreground">
            {item.category}
          </span>
          {(item.tags || []).map((t) => (
            <span
              key={t}
              className="rounded-full bg-muted px-2 py-1 text-[10px] text-muted-foreground"
            >
              {t}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

const formatDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "recently";
  // Avoid hydration mismatches caused by differing server/client locales.
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(date);
};
