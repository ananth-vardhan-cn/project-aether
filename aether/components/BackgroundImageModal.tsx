/* eslint-disable @next/next/no-img-element */

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icons } from './ui/Icons';
import { supabase } from '../lib/supabase';
import { getClientAuthSession } from '../lib/clientAuthSession';
import { imageAssets } from '@/lib/images-data';

type ImageSource = 'aether' | 'unsplash' | 'mine';

type AetherImageResult = {
  id: string;
  url: string;
  label: string;
  source: 'aether' | 'mine';
};

type UnsplashResult = {
  id: string;
  thumbUrl: string;
  fullUrl: string;
  photographerName: string;
  photographerUrl: string;
  imageUrl: string;
};

type GridImageItem = {
  id: string;
  url: string;
  label: string;
};

type BackgroundImageModalProps = {
  isOpen: boolean;
  anchorRect?: {
    left: number;
    top: number;
    right: number;
    bottom: number;
    width: number;
    height: number;
  } | null;
  onClose: () => void;
  canUpload: boolean;
  onRequestSignIn?: () => void;
  onUploadFile: (file: File) => Promise<string>;
  onSelectImage: (payload: { url: string; credit?: { name: string; url: string; imageUrl: string } }) => void;
};

const BUCKET = 'aether-assets';
const AETHER_PREFIX = 'library/aether';
const USER_PREFIX = 'library/users';

async function listPublicImages(prefix: string): Promise<AetherImageResult[]> {
  const { data, error } = await supabase.storage.from(BUCKET).list(prefix, {
    limit: 100,
    sortBy: { column: "created_at", order: "desc" },
  });
  if (error) throw error;
  const files = (data || []).filter((entry) => entry.name && entry.id);
  return files.map((entry) => {
    const path = `${prefix}/${entry.name}`;
    const { data: urlData } = supabase.storage.from(BUCKET).getPublicUrl(path);
    return {
      id: entry.id as string,
      url: urlData.publicUrl,
      label: entry.name,
      source: prefix.startsWith(USER_PREFIX) ? "mine" : "aether",
    };
  });
}

export function BackgroundImageModal({
  isOpen,
  anchorRect,
  onClose,
  canUpload,
  onRequestSignIn,
  onUploadFile,
  onSelectImage,
}: BackgroundImageModalProps) {
  const [mounted, setMounted] = useState(false);
  const [source, setSource] = useState<ImageSource>("aether");
  const [query, setQuery] = useState("");
  const [urlInput, setUrlInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectUrlAndClose = (url: string) => {
    onSelectImage({ url });
    onClose();
  };

  const renderGrid = (items: GridImageItem[], limit: number) => (
    <div className="grid grid-cols-3 gap-2">
      {items.slice(0, limit).map((item) => (
        <button
          key={item.id}
          type="button"
          onClick={() => selectUrlAndClose(item.url)}
          className="group overflow-hidden rounded-xl border border-border bg-card hover:bg-muted micro text-left"
          title={item.label}
        >
          <img
            src={item.url}
            alt={item.label}
            className="h-20 w-full object-cover"
            loading="lazy"
          />
        </button>
      ))}
    </div>
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [panelPos, setPanelPos] = useState<{ x: number; y: number } | null>(
    null
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
  }, [isOpen, source]);

  const clampPos = useMemo(() => {
    return (x: number, y: number, width: number, height: number) => {
      const padding = 12;
      const maxX = Math.max(padding, window.innerWidth - width - padding);
      const maxY = Math.max(padding, window.innerHeight - height - padding);
      return {
        x: Math.min(Math.max(padding, x), maxX),
        y: Math.min(Math.max(padding, y), maxY),
      };
    };
  }, []);

  const computePanelPos = useMemo(() => {
    return (rect: NonNullable<BackgroundImageModalProps["anchorRect"]>) => {
      const assumedWidth = 420;
      const assumedHeight = 640;
      const offset = 12;
      const preferRight = rect.right + offset;
      const preferLeft = rect.left - assumedWidth - offset;
      const hasRoomRight = preferRight + assumedWidth + 12 <= window.innerWidth;
      const hasRoomLeft = preferLeft >= 12;
      const x = hasRoomRight ? preferRight : hasRoomLeft ? preferLeft : preferRight;
      const y = rect.top;
      return clampPos(x, y, assumedWidth, assumedHeight);
    };
  }, [clampPos]);

  useEffect(() => {
    if (!isOpen) {
      setPanelPos(null);
      return;
    }
    if (anchorRect) {
      setPanelPos(computePanelPos(anchorRect));
      return;
    }
    const assumedWidth = 420;
    const assumedHeight = 640;
    setPanelPos(clampPos(window.innerWidth - assumedWidth - 16, 96, assumedWidth, assumedHeight));
  }, [anchorRect, clampPos, computePanelPos, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    if (!panelPos) return;
    const panel = panelRef.current;
    if (!panel) return;

    const clampToViewport = () => {
      const rect = panel.getBoundingClientRect();
      const next = clampPos(panelPos.x, panelPos.y, rect.width, rect.height);
      if (next.x !== panelPos.x || next.y !== panelPos.y) {
        setPanelPos(next);
      }
    };

    clampToViewport();
    const observer = new ResizeObserver(() => clampToViewport());
    observer.observe(panel);
    window.addEventListener("resize", clampToViewport);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", clampToViewport);
    };
  }, [clampPos, isOpen, panelPos]);

  const curatedAether = useMemo(() => {
    const q = query.trim().toLowerCase();
    const items = imageAssets.map((asset) => ({
      id: asset.id,
      url: asset.src,
      label: asset.title,
      source: "aether" as const,
      tags: asset.tags,
    }));
    if (!q) return items;
    return items.filter((item) => {
      const hay = `${item.label} ${(item.tags || []).join(" ")}`.toLowerCase();
      return hay.includes(q);
    });
  }, [query]);

  const [libraryAether, setLibraryAether] = useState<AetherImageResult[]>([]);
  const [libraryMine, setLibraryMine] = useState<AetherImageResult[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;

    const load = async () => {
      try {
        if (source === "aether") {
          const res = await listPublicImages(AETHER_PREFIX);
          if (active) setLibraryAether(res);
        }
        if (source === "mine") {
          if (!canUpload) {
            setLibraryMine([]);
            return;
          }
          const authSession = await getClientAuthSession();
          const userId = authSession.userId || "";
          if (!userId) {
            setLibraryMine([]);
            return;
          }
          const res = await listPublicImages(`${USER_PREFIX}/${userId}`);
          if (active) setLibraryMine(res);
        }
      } catch (err: unknown) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Failed to load images.");
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [canUpload, isOpen, source]);

  const filteredLibrary = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = source === "mine" ? libraryMine : libraryAether;
    if (!q) return base;
    return base.filter((item) => item.label.toLowerCase().includes(q));
  }, [libraryAether, libraryMine, query, source]);

  const [unsplashResults, setUnsplashResults] = useState<UnsplashResult[]>([]);
  const [unsplashLoading, setUnsplashLoading] = useState(false);

  const runUnsplashSearch = async () => {
    const q = query.trim();
    if (!q) return;
    setUnsplashLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/unsplash/search?q=${encodeURIComponent(q)}`, { cache: "no-store" });
      const body = (await res.json().catch(() => ({}))) as { results?: UnsplashResult[]; error?: string };
      if (!res.ok) throw new Error(body.error || "Unsplash search failed.");
      setUnsplashResults(Array.isArray(body.results) ? body.results : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unsplash search failed.");
    } finally {
      setUnsplashLoading(false);
    }
  };

  const handleSetUrl = () => {
    const url = urlInput.trim();
    if (!url) return;
    onSelectImage({ url });
    onClose();
  };

  const handleUploadClick = () => {
    setError(null);
    if (!canUpload) {
      onRequestSignIn?.();
      setError("Sign in to upload images.");
      return;
    }
    fileInputRef.current?.click();
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const url = await onUploadFile(file);
      onSelectImage({ url });
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setBusy(false);
    }
  };

  if (!mounted || !isOpen) return null;

  const tabBtn = (key: ImageSource, label: string) => {
    const active = source === key;
    return (
      <button
        type="button"
        onClick={() => setSource(key)}
        className={`rounded-full px-3 py-2 text-xs font-semibold micro ${
          active ? "bg-background text-foreground" : "text-muted-foreground hover:text-foreground hover:bg-muted"
        }`}
      >
        {label}
      </button>
    );
  };

  return createPortal(
    <div
      ref={panelRef}
      data-aether-floating-panel="true"
      className="fixed w-[420px] max-h-[calc(100vh-6rem)] overflow-hidden rounded-2xl glass-strong glass-border glass-shadow text-foreground z-[320]"
      style={{
        left: panelPos?.x ?? 16,
        top: panelPos?.y ?? 96,
      }}
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <div className="text-sm font-semibold">Background Image</div>
        <button
          type="button"
          className="p-2 rounded-lg border border-border text-muted-foreground hover:text-foreground hover:bg-muted micro"
          onClick={onClose}
          title="Close"
        >
          <Icons.X size={16} />
        </button>
      </div>

      <div className="p-4 space-y-4 overflow-auto max-h-[calc(100vh-10rem)]">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-muted-foreground">Image URL</div>
            <div className="flex items-center gap-2">
              <input
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://images.example.com/background.jpg"
                className="flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none micro focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              />
              <button
                type="button"
                onClick={handleSetUrl}
                className="h-10 px-3 rounded-xl border border-border bg-background text-sm font-semibold text-foreground hover:bg-muted micro"
              >
                Set
              </button>
              <button
                type="button"
                onClick={handleUploadClick}
                disabled={busy}
                className="h-10 px-3 rounded-xl bg-primary text-sm font-semibold text-primary-foreground hover:bg-primary/90 micro disabled:opacity-60"
              >
                {busy ? "Uploading…" : "Upload"}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  e.target.value = "";
                  void handleFileChange(file);
                }}
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="text-xs font-semibold text-muted-foreground">Browse Images</div>
            <div className="inline-flex items-center gap-1 rounded-full border border-border bg-muted p-1">
              {tabBtn("aether", "Badger")}
              {tabBtn("unsplash", "Unsplash")}
              {tabBtn("mine", "Mine")}
            </div>

            <div className="flex items-center gap-2">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={source === "unsplash" ? "Search Unsplash…" : "Search images…"}
                className="flex-1 rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none micro focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
              />
              {source === "unsplash" ? (
                <button
                  type="button"
                  onClick={() => void runUnsplashSearch()}
                  className="h-10 px-3 rounded-xl bg-primary text-sm font-semibold text-primary-foreground hover:bg-primary/90 micro"
                >
                  Search
                </button>
              ) : null}
            </div>
          </div>

          {error ? (
            <div className="rounded-xl border border-red-500/25 bg-red-500/10 p-3 text-xs text-red-200">{error}</div>
          ) : null}

          {source === "aether" ? (
            <div className="space-y-3">
              {renderGrid(curatedAether, 24)}

              {filteredLibrary.length ? (
                <>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Library</div>
                  {renderGrid(filteredLibrary, 24)}
                </>
              ) : null}
            </div>
          ) : null}

          {source === "mine" ? (
            <div className="space-y-3">
              {!canUpload ? (
                <div className="rounded-xl border border-border bg-muted p-4 text-xs text-muted-foreground">
                  Sign in to see your saved images.
                </div>
              ) : filteredLibrary.length ? (
                renderGrid(filteredLibrary, 36)
              ) : (
                <div className="rounded-xl border border-border bg-muted p-6 text-xs text-muted-foreground text-center">
                  No saved images yet.
                </div>
              )}
            </div>
          ) : null}

          {source === "unsplash" ? (
            <div className="space-y-3">
              {unsplashLoading ? (
                <div className="rounded-xl border border-border bg-muted p-4 text-xs text-muted-foreground">
                  Searching Unsplash…
                </div>
              ) : unsplashResults.length ? (
                <div className="grid grid-cols-3 gap-2">
                  {unsplashResults.slice(0, 36).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectImage({
                          url: item.fullUrl,
                          credit: { name: item.photographerName, url: item.photographerUrl, imageUrl: item.imageUrl },
                        });
                        onClose();
                      }}
                      className="group overflow-hidden rounded-xl border border-border bg-card hover:bg-muted micro text-left"
                      title={`Photo by ${item.photographerName}`}
                    >
                      <img src={item.thumbUrl} alt="Unsplash result" className="h-20 w-full object-cover" loading="lazy" />
                      <div className="px-2 py-1.5 text-[10px] text-muted-foreground truncate">
                        by{" "}
                        <a
                          href={item.imageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-foreground hover:underline"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {item.photographerName}
                        </a>
                      </div>
                    </button>
                  ))}
                </div>
              ) : query.trim() ? (
                <div className="rounded-xl border border-border bg-muted p-6 text-xs text-muted-foreground text-center">
                  No results.
                </div>
              ) : null}
            </div>
          ) : null}
      </div>
    </div>
    ,
    document.body
  );
}
