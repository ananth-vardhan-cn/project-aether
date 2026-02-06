"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { ComponentDetail } from "@/lib/components-types";
import { buildComponentSrcDoc, type PreviewStage } from "@/lib/componentPreview";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";

type ComponentDetailViewProps = {
  item: ComponentDetail;
};

export function ComponentDetailView({ item }: ComponentDetailViewProps) {
  const [stage, setStage] = useState<PreviewStage>("dark");
  const [activePane, setActivePane] = useState<"split" | "preview">("split");

  useEffect(() => {
    void fetch(`/api/components/${encodeURIComponent(item.slug)}/view`, {
      method: "POST",
      cache: "no-store",
      keepalive: true,
    }).catch(() => {});
  }, [item.slug]);

  const srcDoc = useMemo(
    () => buildComponentSrcDoc({ code: item.code, background: item.background, category: item.category, stage }),
    [item.background, item.category, item.code, stage]
  );
  const codeLines = useMemo(() => item.code.split("\n"), [item.code]);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(item.code);
    } catch {
      // ignore
    }
  };

  const downloadHtml = () => {
    void fetch(`/api/components/${encodeURIComponent(item.slug)}/download`, {
      method: "POST",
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
        </div>
      </div>

      {activePane === "preview" ? (
        <div className="bg-[#0f0f12]">
          <div className="h-[70vh] w-full">
            <iframe
              title={`${item.title} preview`}
              srcDoc={srcDoc}
              sandbox="allow-scripts allow-forms allow-modals"
              className="h-full w-full border-0"
            />
          </div>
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
                  <code>{item.code}</code>
                </pre>
              </div>
            </div>
          </div>

          <div className="bg-[#0f0f12]">
            <div className="h-[70vh] w-full">
              <iframe
                title={`${item.title} preview`}
                srcDoc={srcDoc}
                sandbox="allow-scripts allow-forms allow-modals"
                className="h-full w-full border-0"
              />
            </div>
          </div>
        </div>
      )}

      <div className="border-t border-border px-4 py-3 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-2">
          {item.description ? <span>{item.description}</span> : null}
          {item.description ? <span className="opacity-40">•</span> : null}
          <span>Updated {formatDate(item.updatedAt)}</span>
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
