import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icons } from './ui/Icons';
import type { File as ProjectFile } from '../types';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { inlineProjectAssetsForSrcDoc } from '../lib/previewPipeline';

/* eslint-disable @next/next/no-img-element */

type PublishPanelProps = {
    isOpen: boolean;
    onClose: () => void;
    defaultName: string;
    defaultAuthor: string;
    files: ProjectFile[];
};

type PublishResult = {
    slug: string;
};

const INLINE_ORIG_HREF_ATTR = 'data-aether-inline-orig-href';
const INLINE_ORIG_SRC_ATTR = 'data-aether-inline-orig-src';

const PUBLISH_INLINE_CONFIG = {
    injectAttr: 'data-aether-inline-inject',
    idAttr: 'data-aether-inline-id',
    selectedAttr: 'data-aether-inline-selected',
    hoverAttr: 'data-aether-inline-hover',
    inlineOrigHrefAttr: INLINE_ORIG_HREF_ATTR,
    inlineOrigSrcAttr: INLINE_ORIG_SRC_ATTR,
} as const;


async function getFreshAccessToken() {
    if (!isSupabaseConfigured) return null;

    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    const expiresAt = typeof session.expires_at === 'number' ? session.expires_at : null;
    if (expiresAt && expiresAt < nowSec + 30) {
        const refreshed = await supabase.auth.refreshSession().catch(() => null);
        const token = refreshed?.data?.session?.access_token;
        if (token) return token;
    }

    return session.access_token;
}

function normalizeProjectFiles(files: ProjectFile[]) {
    return files.map((file) => ({
        ...file,
        name: file.name.replace(/^\.\/+/, '').replace(/^\/+/, ''),
    }));
}

function pickEntryHtmlFile(files: ProjectFile[]) {
    const htmlFiles = files.filter((file) => file.type === 'html' || /\.(html?|htm)$/i.test(file.name));
    if (!htmlFiles.length) return null;

    const index = htmlFiles.find((file) => file.name.toLowerCase() === 'index.html' || file.name.toLowerCase() === 'index.htm');
    return index || htmlFiles.sort((a, b) => a.name.split('/').length - b.name.split('/').length)[0];
}

function sanitizeHtmlFileBaseName(input: string) {
    const base = (input || '').trim() || 'template';
    const cleaned = base
        .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-')
        .replace(/\s+/g, ' ')
        .trim();
    return cleaned || 'template';
}

function stripInlineMetadata(html: string) {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll(`[${INLINE_ORIG_HREF_ATTR}]`).forEach((node) => node.removeAttribute(INLINE_ORIG_HREF_ATTR));
    doc.querySelectorAll(`[${INLINE_ORIG_SRC_ATTR}]`).forEach((node) => node.removeAttribute(INLINE_ORIG_SRC_ATTR));
    return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

async function getImageDimensions(url: string) {
    return new Promise<{ width: number; height: number }>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
        img.onerror = () => reject(new Error('Failed to load captured image.'));
        img.src = url;
    });
}

function buildPublishHtmlPayload(files: ProjectFile[], title: string) {
    const normalizedFiles = normalizeProjectFiles(files);
    const entry = pickEntryHtmlFile(normalizedFiles);
    if (!entry) {
        throw new Error('This project has no HTML file to publish.');
    }

    const inlined = inlineProjectAssetsForSrcDoc(entry.content || '', normalizedFiles, entry.name, PUBLISH_INLINE_CONFIG);
    const publishHtml = stripInlineMetadata(inlined);
    const htmlFileName = `${sanitizeHtmlFileBaseName(title)}.html`;
    return { publishHtml, htmlFileName };
}

export function PublishPanel({
    isOpen,
    onClose,
    defaultName,
    defaultAuthor,
    files,
}: PublishPanelProps) {
    const [name, setName] = useState(defaultName);
    const [author, setAuthor] = useState(defaultAuthor);
    const [description, setDescription] = useState('');
    const [cover, setCover] = useState<File | null>(null);
    const [screenshots, setScreenshots] = useState<File[]>([]);
    const [isPublishing, setIsPublishing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<PublishResult | null>(null);
    const [coverMeta, setCoverMeta] = useState<{ sizeKb: number; width: number; height: number } | null>(null);

    const coverUrl = useMemo(() => {
        if (!cover) return null;
        return URL.createObjectURL(cover);
    }, [cover]);

    const panelRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (!coverUrl || !cover) {
            setCoverMeta(null);
            return;
        }

        let active = true;
        getImageDimensions(coverUrl)
            .then((dims) => {
                if (!active) return;
                setCoverMeta({
                    sizeKb: Math.max(0.1, cover.size / 1024),
                    width: dims.width,
                    height: dims.height,
                });
            })
            .catch(() => {
                if (!active) return;
                setCoverMeta(null);
            });

        return () => {
            active = false;
        };
    }, [cover, coverUrl]);

    useEffect(() => {
        if (!isOpen) return;

        setName(defaultName);
        setAuthor(defaultAuthor);
        setDescription('');
        setCover(null);
        setScreenshots([]);
        setIsPublishing(false);
        setError(null);
        setResult(null);

        // Focus the panel so ESC feels natural
        setTimeout(() => panelRef.current?.focus(), 0);
    }, [defaultAuthor, defaultName, isOpen]);

    useEffect(() => {
        if (!isOpen) return;

        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen, onClose]);

    const canPublish = Boolean(files?.length) && Boolean(cover) && !isPublishing;

    const marketplaceUrl = useMemo(() => {
        if (!result) return null;
        return `/marketplace/${result.slug}`;
    }, [result]);

    const handlePublish = async () => {
        setError(null);
        if (!files?.length) {
            setError('No project files available to publish yet.');
            return;
        }
        if (!cover) {
            setError('Preview image is required.');
            return;
        }

        setIsPublishing(true);
        try {
            const { publishHtml, htmlFileName } = buildPublishHtmlPayload(files, name);
            const htmlFile = new File([publishHtml], htmlFileName, { type: 'text/html' });

            const formData = new FormData();
            formData.append('file', htmlFile);
            formData.append('name', name.trim());
            formData.append('author', author.trim());
            formData.append('description', description.trim());
            formData.append('cover', cover);
            screenshots.slice(0, 2).forEach((shot) => formData.append('screenshots', shot));

            const accessToken = await getFreshAccessToken();
            if (!accessToken) {
                throw new Error('Sign in to publish.');
            }

            const controller = new AbortController();
            const timeoutId = window.setTimeout(() => controller.abort(), 2 * 60 * 1000);
            const response = await fetch('/api/marketplace', {
                method: 'POST',
                body: formData,
                signal: controller.signal,
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                },
            }).finally(() => window.clearTimeout(timeoutId));

            const payload = (await response.json().catch(() => ({}))) as {
                error?: string;
                item?: { slug?: string };
            };
            if (!response.ok) {
                throw new Error(payload?.error || 'Failed to publish.');
            }

            const slug = payload?.item?.slug;
            if (!slug) {
                throw new Error('Publish succeeded but no slug was returned.');
            }
            setResult({ slug });
            window.dispatchEvent(new CustomEvent('marketplace:templatesUpdated'));
        } catch (err: unknown) {
            if (err instanceof DOMException && err.name === 'AbortError') {
                setError('Publish timed out. Try again.');
                return;
            }
            setError(err instanceof Error ? err.message : 'Failed to publish.');
        } finally {
            setIsPublishing(false);
        }
    };

    if (!isOpen) return null;

    return ( 
        <div className="fixed inset-0 z-[120]"> 
            <div 
                className="absolute inset-0 bg-black/70 backdrop-blur-sm" 
                onClick={onClose} 
            /> 
            <div 
                ref={panelRef} 
                tabIndex={-1} 
                className="absolute right-0 top-0 h-full w-full max-w-[420px] glass-strong border-l border-border glass-shadow flex flex-col outline-none text-foreground" 
            > 
                <div className="shrink-0 border-b border-border p-4"> 
                    <div className="flex items-start justify-between gap-3"> 
                        <div> 
                            <p className="text-sm font-semibold text-foreground">Publish to marketplace</p> 
                            <p className="text-xs text-muted-foreground mt-1"> 
                                Publish a single HTML file to the marketplace. Linked CSS/JS will be inlined automatically. 
                            </p> 
                        </div> 
                        <button 
                            onClick={onClose} 
                            className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted/80 rounded-full micro" 
                            title="Close" 
                        > 
                            <Icons.X size={18} /> 
                        </button> 
                    </div> 
                </div> 

                <div className="flex-1 overflow-y-auto p-4 space-y-5"> 
                    {result && marketplaceUrl ? ( 
                        <div className="rounded-2xl border border-border bg-card p-4 shadow-sm"> 
                            <p className="text-sm text-foreground font-semibold">Published!</p> 
                            <a 
                                href={marketplaceUrl} 
                                className="mt-2 inline-flex items-center gap-2 text-sm font-medium text-primary hover:underline" 
                            > 
                                Open marketplace listing <Icons.ExternalLink size={16} /> 
                            </a> 
                        </div> 
                    ) : null} 
 
                    {error ? ( 
                        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-200"> 
                            {error} 
                        </div> 
                    ) : null} 
 
                    <div> 
                        <label className="block text-xs font-semibold text-muted-foreground mb-2">Title</label> 
                        <input 
                            value={name} 
                            onChange={(e) => setName(e.target.value)} 
                            className="w-full px-4 py-3 bg-background border border-border rounded-2xl text-foreground placeholder:text-muted-foreground micro focus:outline-none focus:ring-2 focus:ring-primary/25" 
                            placeholder="Template title" 
                        /> 
                    </div> 

                    <div className="grid gap-4 grid-cols-2">
                        <div>
                            <label className="block text-xs font-semibold text-muted-foreground mb-2">Author</label> 
                            <input 
                                value={author} 
                                onChange={(e) => setAuthor(e.target.value)} 
                                className="w-full px-4 py-3 bg-background border border-border rounded-2xl text-foreground placeholder:text-muted-foreground micro focus:outline-none focus:ring-2 focus:ring-primary/25" 
                                placeholder="Your name" 
                            /> 
                        </div>
                        <div>
                            <label className="block text-xs font-semibold text-muted-foreground mb-2">Description</label> 
                            <input 
                                value={description} 
                                onChange={(e) => setDescription(e.target.value)} 
                                className="w-full px-4 py-3 bg-background border border-border rounded-2xl text-foreground placeholder:text-muted-foreground micro focus:outline-none focus:ring-2 focus:ring-primary/25" 
                                placeholder="Short summary" 
                            /> 
                        </div>
                    </div>

                    {/* Preview image section */}
                    <div>
                        <div className="flex items-center justify-between gap-3">
                            <div> 
                                <p className="text-xs font-semibold text-foreground">Preview image (required)</p> 
                                <p className="text-[11px] text-muted-foreground mt-1">Upload a preview image to publish.</p> 
                            </div> 
                        </div> 
 
                        <div className="mt-3 rounded-2xl border border-border bg-card overflow-hidden shadow-sm"> 
                            {coverUrl ? ( 
                                <div> 
                                    <img src={coverUrl} alt="Preview" className="w-full h-auto block" /> 
                                    <div className="flex items-center justify-between px-3 py-2 border-t border-border text-[11px] text-muted-foreground"> 
                                        <span> 
                                            Size: {coverMeta ? `${coverMeta.sizeKb.toFixed(1)} KB` : '—'} 
                                        </span> 
                                        <span> 
                                            Resolution: {coverMeta ? `${coverMeta.width}x${coverMeta.height}` : '—'} 
                                        </span> 
                                    </div> 
                                    <button 
                                        type="button" 
                                        onClick={() => setCover(null)} 
                                        className="w-full px-3 py-2 text-xs text-muted-foreground hover:text-foreground hover:bg-muted/80 micro border-t border-border" 
                                    > 
                                        Remove 
                                    </button> 
                                </div> 
                            ) : ( 
                                <div className="p-4"> 
                                    <div className="flex items-center justify-between"> 
                                        <div className="text-sm text-muted-foreground"> 
                                            No preview uploaded yet.
                                        </div> 
                                        <label className="px-4 py-2 rounded-full bg-background border border-border text-sm font-medium text-foreground hover:bg-muted/80 cursor-pointer micro shadow-sm"> 
                                            Upload 
                                            <input 
                                                type="file" 
                                                accept="image/png,image/jpeg,image/webp,image/gif"
                                                className="hidden"
                                                onChange={(e) => {
                                                    const file = e.target.files?.[0] ?? null;
                                                    setCover(file);
                                                    e.target.value = '';
                                                }}
                                            />
                                        </label>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Extra screenshots section */}
                    <div> 
                        <div className="flex items-center justify-between gap-3"> 
                            <div> 
                                <p className="text-xs font-semibold text-foreground">Extra screenshots (optional)</p> 
                                <p className="text-[11px] text-muted-foreground mt-1">Upload up to 2 additional images.</p> 
                            </div> 
                            <label className="px-4 py-2 rounded-full bg-background border border-border text-sm font-medium text-foreground hover:bg-muted/80 cursor-pointer micro shadow-sm"> 
                                Upload 
                                <input 
                                    type="file" 
                                    accept="image/png,image/jpeg,image/webp,image/gif"
                                    multiple
                                    className="hidden"
                                    onChange={(e) => {
                                        const picked = Array.from(e.target.files ?? []);
                                        const merged = [...screenshots, ...picked].slice(0, 2);
                                        setScreenshots(merged);
                                        e.target.value = '';
                                    }}
                                />
                            </label>
                        </div>
 
                        {screenshots.length ? ( 
                            <div className="mt-3 grid grid-cols-2 gap-2"> 
                                {screenshots.map((shot, idx) => ( 
                                    <div key={`${shot.name}-${idx}`} className="rounded-2xl border border-border bg-card overflow-hidden shadow-sm"> 
                                        <img 
                                            src={URL.createObjectURL(shot)} 
                                            alt={`Screenshot ${idx + 1}`} 
                                            className="w-full h-28 object-cover" 
                                        /> 
                                        <button 
                                            type="button" 
                                            onClick={() => setScreenshots((prev) => prev.filter((_, i) => i !== idx))} 
                                            className="w-full px-3 py-2 text-[11px] text-muted-foreground hover:text-foreground hover:bg-muted/80 micro" 
                                        > 
                                            Remove 
                                        </button> 
                                    </div> 
                                ))} 
                            </div> 
                        ) : ( 
                            <p className="mt-3 text-xs text-muted-foreground">No extra screenshots.</p> 
                        )} 
                    </div> 
                </div> 
 
                <div className="shrink-0 border-t border-border p-4 flex items-center justify-between gap-3"> 
                    <button 
                        onClick={onClose} 
                        className="px-4 py-2 rounded-full border border-border bg-background text-foreground shadow-sm micro hover:bg-muted/80" 
                    > 
                        Cancel 
                    </button> 
                    <button 
                        onClick={handlePublish} 
                        disabled={!canPublish} 
                        className="px-4 py-2 rounded-full bg-primary text-primary-foreground font-medium hover:bg-primary/90 micro disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 shadow-sm active:scale-[0.98]" 
                        title={!files?.length ? 'Generate a project first' : undefined} 
                    > 
                        {isPublishing ? (
                            <>
                                <Icons.Loader2 size={16} className="animate-spin" />
                                Publishing...
                            </>
                        ) : (
                            <>
                                <Icons.Box size={16} />
                                Publish
                            </>
                        )}
                    </button>
                </div>
            </div>
        </div>
    );
}
