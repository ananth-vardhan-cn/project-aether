"use client";

import { useEffect, useMemo, useState } from "react";
import type { File as ProjectFile } from "@/aether/types";
import type { TemplateManifest } from "@/lib/marketplace-types";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";

type TemplateViewerProps = {
  slug: string;
  entryPath?: string;
};

type FileResponse = {
  content?: string;
  binary?: boolean;
};

const tabs = [
  { key: "preview", label: "Preview" },
  { key: "code", label: "Code" },
] as const;

export function MarketplaceTemplateViewer({ slug }: TemplateViewerProps) {
  const [activeTab, setActiveTab] = useState<(typeof tabs)[number]["key"]>(
    "preview"
  );
  const [manifest, setManifest] = useState<TemplateManifest | null>(null);
  const [files, setFiles] = useState<ProjectFile[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<string>("");

  useEffect(() => {
    void fetch(`/api/marketplace/${encodeURIComponent(slug)}/view`, {
      method: "POST",
      cache: "no-store",
      keepalive: true,
    }).catch(() => {});
  }, [slug]);

  useEffect(() => {
    let active = true;
    setIsLoading(true);
    setError(null);

    const inferType = (filePath: string): ProjectFile["type"] => {
      const ext = filePath.split(".").pop()?.toLowerCase();
      switch (ext) {
        case "css":
          return "css";
        case "json":
          return "json";
        case "js":
        case "jsx":
          return "javascript";
        case "ts":
        case "tsx":
          return "typescript";
        case "html":
          return "html";
        default:
          return "typescript";
      }
    };

    const load = async () => {
      const manifestResponse = await fetch(`/api/marketplace/${slug}/manifest`);
      if (!manifestResponse.ok) throw new Error("Unable to load template manifest.");
      const data = (await manifestResponse.json()) as TemplateManifest;
      if (!active) return;
      setManifest(data);

      const textFiles = (data.files || []).filter((f) => f.type === "text");
      const results = await Promise.all(
        textFiles.map(async (file) => {
          const response = await fetch(
            `/api/marketplace/${slug}/file?path=${encodeURIComponent(file.path)}`
          );
          if (!response.ok) return null;
          const payload = (await response.json()) as FileResponse;
          if (payload.binary) return null;
          return {
            name: file.path,
            content: payload.content ?? "",
            type: inferType(file.path),
          } satisfies ProjectFile;
        })
      );

      if (!active) return;
      setFiles(results.filter((r): r is ProjectFile => Boolean(r)));
    };

    load()
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Unable to load template.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug]);

  const isCodeView = activeTab === "code";

  const previewUrl = useMemo(() => `/api/marketplace/${slug}/preview`, [slug]);

  const normalizedFiles = useMemo(() => {
    const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name));
    return sorted;
  }, [files]);

  useEffect(() => {
    if (selectedFile) return;
    if (!normalizedFiles.length) return;
    const preferred =
      normalizedFiles.find((f) => f.name.toLowerCase() === "index.html")?.name ??
      normalizedFiles[0].name;
    setSelectedFile(preferred);
  }, [normalizedFiles, selectedFile]);

  const activeFile = useMemo(
    () => normalizedFiles.find((f) => f.name === selectedFile) ?? null,
    [normalizedFiles, selectedFile]
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <SegmentedControl
            value={activeTab}
            onValueChange={setActiveTab}
            options={tabs.map((tab) => ({ value: tab.key, label: tab.label }))}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="rounded-full shadow-sm">
            <a href={`/api/marketplace/${slug}/download`}>Download zip</a>
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-4">
        {isLoading ? (
          <div className="flex min-h-[520px] items-center justify-center rounded-xl border border-dashed border-border bg-muted p-4 text-sm text-muted-foreground">
            Loading template...
          </div>
        ) : error ? (
          <div className="flex min-h-[520px] items-center justify-center rounded-xl border border-dashed border-border bg-muted p-4 text-center text-sm text-muted-foreground">
            {error}
          </div>
        ) : !manifest?.entryPath ? (
          <div className="flex min-h-[520px] items-center justify-center rounded-xl border border-dashed border-border bg-muted p-4 text-center text-sm text-muted-foreground">
            No preview entry found for this template.
          </div>
        ) : (
          <>
            {isCodeView ? (
              <div className="overflow-hidden rounded-xl border border-border bg-card">
                <div className="grid min-h-[520px] grid-cols-1 md:grid-cols-[260px_minmax(0,1fr)]">
                  <div className="border-b border-border bg-card p-3 md:border-b-0 md:border-r">
                    <p className="text-xs font-medium text-muted-foreground">Files</p>
                    <div className="mt-3 space-y-1">
                      {normalizedFiles.map((file) => (
                        <button
                          key={file.name}
                          type="button"
                          onClick={() => setSelectedFile(file.name)}
                          className={`w-full truncate rounded-xl px-3 py-2 text-left text-xs font-medium transition ${
                            file.name === selectedFile
                              ? "bg-muted text-foreground"
                              : "text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                          }`}
                        >
                          {file.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="min-h-[520px] overflow-auto bg-[#0c1216] p-4">
                    <p className="text-xs font-medium text-white/60">
                      {activeFile?.name ?? "Select a file"}
                    </p>
                    <pre className="mt-3 whitespace-pre-wrap text-xs leading-relaxed text-white/80">
                      {activeFile?.content ?? ""}
                    </pre>
                  </div>
                </div>
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-border bg-[#0c1216]">
                <iframe
                  src={previewUrl}
                  className="h-[520px] w-full bg-white"
                  sandbox="allow-scripts allow-forms allow-modals"
                  title={`Preview ${slug}`}
                />
              </div>
            )}
          </>
        )}

        {manifest?.files?.length ? (
          <p className="mt-3 text-xs font-medium text-muted-foreground">
            {manifest.files.length} files
          </p>
        ) : null}
      </div>
    </div>
  );
}
