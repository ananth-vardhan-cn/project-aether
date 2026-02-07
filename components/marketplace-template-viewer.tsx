"use client";

import { useEffect, useMemo, useState } from "react";
import type { File as ProjectFile } from "@/aether/types";
import type { TemplateManifest } from "@/lib/marketplace-types";
import { useAuth } from "@/aether/hooks/useAuth";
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
  const { session } = useAuth();
  const [activeTab, setActiveTab] = useState<(typeof tabs)[number]["key"]>(
    "preview"
  );
  const [manifest, setManifest] = useState<TemplateManifest | null>(null);
  const [files, setFiles] = useState<ProjectFile[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<string>("");
  const [locked, setLocked] = useState(false);
  const [downloadPending, setDownloadPending] = useState(false);

  useEffect(() => {
    // Best-effort analytics; never block rendering.
    // In dev, Strict Mode mount/unmount probing can run effects twice.
    // Deferring the ping and clearing on cleanup prevents double increments in development.
    const handle = window.setTimeout(() => {
      void fetch(`/api/marketplace/${encodeURIComponent(slug)}/view`, {
        method: "POST",
        cache: "no-store",
        keepalive: true,
      }).catch(() => {});
    }, 0);
    return () => window.clearTimeout(handle);
  }, [slug]);

  useEffect(() => {
    let active = true;
    setError(null);
    setLocked(false);

    if (activeTab !== "code") return () => {
      active = false;
    };

    setIsLoading(true);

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
      const headers = session?.access_token
        ? { Authorization: `Bearer ${session.access_token}` }
        : undefined;

      const manifestResponse = await fetch(`/api/marketplace/${slug}/manifest`, { headers });
      if (!manifestResponse.ok) {
        const body = (await manifestResponse.json().catch(() => null)) as null | { error?: string };
        if ([401, 402, 403].includes(manifestResponse.status)) {
          setLocked(true);
          return;
        }
        throw new Error(body?.error || "Unable to load template manifest.");
      }
      const data = (await manifestResponse.json()) as TemplateManifest;
      if (!active) return;
      setManifest(data);

      const textFiles = (data.files || []).filter((f) => f.type === "text");
      const results = await Promise.all(
        textFiles.map(async (file) => {
          const response = await fetch(
            `/api/marketplace/${slug}/file?path=${encodeURIComponent(file.path)}`,
            { headers }
          );
          if (!response.ok) {
            if ([401, 402, 403].includes(response.status)) {
              setLocked(true);
            }
            return null;
          }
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
  }, [activeTab, session?.access_token, slug]);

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

  const handleDownload = async () => {
    if (downloadPending) return;
    setDownloadPending(true);
    setError(null);
    try {
      const headers = session?.access_token
        ? { Authorization: `Bearer ${session.access_token}` }
        : undefined;
      const res = await fetch(`/api/marketplace/${slug}/download-url`, { headers, cache: "no-store" });
      const body = (await res.json().catch(() => null)) as null | { url?: string; error?: string };
      if (!res.ok || !body?.url) {
        if ([401, 402, 403].includes(res.status)) {
          setLocked(true);
          throw new Error(body?.error || "Upgrade to Pro to download.");
        }
        throw new Error(body?.error || "Download failed.");
      }
      window.location.href = body.url;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Download failed.");
    } finally {
      setDownloadPending(false);
    }
  };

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
          <Button
            type="button"
            variant="outline"
            className="rounded-full shadow-sm"
            onClick={handleDownload}
            disabled={downloadPending}
          >
            {downloadPending ? "Preparing..." : "Download zip"}
          </Button>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-4">
        {isCodeView ? (
          isLoading ? (
            <div className="flex min-h-[520px] items-center justify-center rounded-xl border border-dashed border-border bg-muted p-4 text-sm text-muted-foreground">
              Loading code...
            </div>
          ) : locked ? (
            <div className="flex min-h-[520px] items-center justify-center rounded-xl border border-dashed border-border bg-muted p-6 text-center">
              <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm">
                <div className="text-xs font-semibold tracking-wide text-muted-foreground">
                  PRO TEMPLATE
                </div>
                <div className="mt-2 text-sm text-muted-foreground">
                  This is a premium template. Upgrade to Pro to view and edit the source code.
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
          ) : error ? (
            <div className="flex min-h-[520px] items-center justify-center rounded-xl border border-dashed border-border bg-muted p-4 text-center text-sm text-muted-foreground">
              {error}
            </div>
          ) : !manifest?.entryPath ? (
            <div className="flex min-h-[520px] items-center justify-center rounded-xl border border-dashed border-border bg-muted p-4 text-center text-sm text-muted-foreground">
              No code available for this template.
            </div>
          ) : (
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
          )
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

        {manifest?.files?.length ? (
          <p className="mt-3 text-xs font-medium text-muted-foreground">
            {manifest.files.length} files
          </p>
        ) : null}
      </div>
    </div>
  );
}
