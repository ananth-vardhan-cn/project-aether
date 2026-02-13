import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Icons } from './ui/Icons';
import type { File as ProjectFile } from '../types';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { inlineProjectAssetsForSrcDoc } from '../lib/previewPipeline';

/* eslint-disable @next/next/no-img-element */

type PublishTab = 'general' | 'seo';

type SeoEntry = {
    title: string;
    keywords: string;
    description: string;
    faviconPath?: string;
};

type PublishResult = {
    slug: string;
};

type ProjectPageOption = {
    pageSlug: string;
    name: string;
};

type PublishPanelProps = {
    isOpen: boolean;
    onClose: () => void;
    projectId: string;
    defaultName: string;
    defaultAuthor: string;
    defaultPageSlug: string;
    projectPages: ProjectPageOption[];
    files: ProjectFile[];
    canPublish: boolean;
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

function slugify(value: string) {
    return String(value || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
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
    projectId,
    defaultName,
    defaultAuthor,
    defaultPageSlug,
    projectPages,
    files,
    canPublish,
}: PublishPanelProps) {
    const [activeTab, setActiveTab] = useState<PublishTab>('general');
    const [publishSlug, setPublishSlug] = useState(slugify(defaultName) || 'my-project');
    const [pageSlug, setPageSlug] = useState(defaultPageSlug || 'home');
    const [title, setTitle] = useState(defaultName);
    const [author, setAuthor] = useState(defaultAuthor);
    const [seoByPage, setSeoByPage] = useState<Record<string, SeoEntry>>({});
    const [isPrivate, setIsPrivate] = useState(false);
    const [includeWatermark, setIncludeWatermark] = useState(true);
    const [shareSourceCode, setShareSourceCode] = useState(true);
    const [canUsePrivate, setCanUsePrivate] = useState(false);
    const [cover, setCover] = useState<File | null>(null);
    const [existingCoverUrl, setExistingCoverUrl] = useState<string | null>(null);
    const [faviconFile, setFaviconFile] = useState<File | null>(null);
    const [slugCheckState, setSlugCheckState] = useState<'idle' | 'checking' | 'available' | 'taken' | 'error'>('idle');
    const [slugCheckMessage, setSlugCheckMessage] = useState('');
    const [isLoadingSettings, setIsLoadingSettings] = useState(false);
    const [isPublishing, setIsPublishing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<PublishResult | null>(null);

    const panelRef = useRef<HTMLDivElement>(null);
    const wasOpenRef = useRef(false);
    const coverObjectUrl = useMemo(() => (cover ? URL.createObjectURL(cover) : null), [cover]);

    const pageOptions = useMemo(() => {
        const seen = new Set<string>();
        const options: ProjectPageOption[] = [];
        projectPages.forEach((page) => {
            const slug = slugify(page.pageSlug || page.name || '');
            if (!slug || seen.has(slug)) return;
            seen.add(slug);
            options.push({
                pageSlug: slug,
                name: page.name || page.pageSlug || slug,
            });
        });
        if (!options.length) {
            options.push({ pageSlug: slugify(defaultPageSlug || 'home') || 'home', name: 'Home' });
        }
        return options;
    }, [defaultPageSlug, projectPages]);

    useEffect(() => {
        if (!isOpen) {
            wasOpenRef.current = false;
            return;
        }
        if (wasOpenRef.current) return;
        wasOpenRef.current = true;
        const normalizedDefaultPage = pageOptions.find((entry) => entry.pageSlug === slugify(defaultPageSlug || ''))?.pageSlug || pageOptions[0]?.pageSlug || 'home';
        setPublishSlug(slugify(defaultName) || 'my-project');
        setPageSlug(normalizedDefaultPage);
        setTitle(defaultName);
        setAuthor(defaultAuthor);
        setSeoByPage({ [normalizedDefaultPage]: { title: '', keywords: '', description: '' } });
        setIsPrivate(false);
        setIncludeWatermark(true);
        setShareSourceCode(true);
        setCanUsePrivate(false);
        setCover(null);
        setExistingCoverUrl(null);
        setFaviconFile(null);
        setSlugCheckState('idle');
        setSlugCheckMessage('');
        setIsLoadingSettings(false);
        setIsPublishing(false);
        setError(null);
        setResult(null);
        setTimeout(() => panelRef.current?.focus(), 0);
    }, [defaultAuthor, defaultName, defaultPageSlug, isOpen, pageOptions]);

    useEffect(() => {
        if (!isOpen || !projectId) return;
        let active = true;
        const run = async () => {
            setIsLoadingSettings(true);
            try {
                const accessToken = await getFreshAccessToken();
                if (!accessToken) return;
                const params = new URLSearchParams({
                    intent: 'studio-settings',
                    projectId,
                    defaultTitle: defaultName,
                    defaultPageSlug: defaultPageSlug || 'home',
                });
                const response = await fetch(`/api/marketplace?${params.toString()}`, {
                    headers: { Authorization: `Bearer ${accessToken}` },
                    cache: 'no-store',
                });
                const payload = (await response.json().catch(() => null)) as null | {
                    settings?: {
                        publishSlug?: string;
                        title?: string;
                        pageSlug?: string;
                        seoByPage?: Record<string, SeoEntry>;
                        isPrivate?: boolean;
                        includeWatermark?: boolean;
                        shareSourceCode?: boolean;
                        canUsePrivate?: boolean;
                        previewImageUrl?: string;
                    };
                };
                if (!response.ok || !payload?.settings || !active) return;
                const settings = payload.settings;
                const normalizedPage = slugify(settings.pageSlug || '') || pageOptions[0]?.pageSlug || 'home';
                setPublishSlug(slugify(settings.publishSlug || '') || slugify(defaultName) || 'my-project');
                setTitle(String(settings.title || defaultName));
                setPageSlug(normalizedPage);
                setSeoByPage({
                    ...(settings.seoByPage || {}),
                    [normalizedPage]: (settings.seoByPage || {})[normalizedPage] || { title: '', keywords: '', description: '' },
                });
                setCanUsePrivate(Boolean(settings.canUsePrivate));
                setIsPrivate(Boolean(settings.canUsePrivate && settings.isPrivate));
                setIncludeWatermark(settings.includeWatermark !== false);
                setShareSourceCode(settings.canUsePrivate ? settings.shareSourceCode !== false : true);
                setExistingCoverUrl(settings.previewImageUrl || null);
            } finally {
                if (active) setIsLoadingSettings(false);
            }
        };
        void run();
        return () => {
            active = false;
        };
    }, [defaultName, defaultPageSlug, isOpen, pageOptions, projectId]);

    useEffect(() => {
        if (!isOpen) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [isOpen, onClose]);

    useEffect(() => {
        return () => {
            if (coverObjectUrl) URL.revokeObjectURL(coverObjectUrl);
        };
    }, [coverObjectUrl]);

    const currentSeo = seoByPage[pageSlug] || { title: '', keywords: '', description: '' };
    const previewUrl = coverObjectUrl || existingCoverUrl;
    const canSubmit = canPublish && Boolean(files?.length) && Boolean(previewUrl) && !isPublishing;
    const marketplaceUrl = result ? `/marketplace/${result.slug}` : null;

    const updateCurrentSeo = (updates: Partial<SeoEntry>) => {
        setSeoByPage((prev) => ({
            ...prev,
            [pageSlug]: {
                ...(prev[pageSlug] || { title: '', keywords: '', description: '' }),
                ...updates,
            },
        }));
    };

    const checkSlugAvailability = async () => {
        setSlugCheckState('checking');
        setSlugCheckMessage('');
        try {
            const normalized = slugify(publishSlug);
            if (!normalized) {
                setSlugCheckState('error');
                setSlugCheckMessage('Enter a URL slug first.');
                return false;
            }
            const accessToken = await getFreshAccessToken();
            if (!accessToken) {
                setSlugCheckState('error');
                setSlugCheckMessage('Sign in to check URL availability.');
                return false;
            }
            const params = new URLSearchParams({ intent: 'slug-check', slug: normalized, projectId });
            const response = await fetch(`/api/marketplace?${params.toString()}`, {
                headers: { Authorization: `Bearer ${accessToken}` },
                cache: 'no-store',
            });
            const payload = (await response.json().catch(() => null)) as null | { available?: boolean; error?: string };
            if (!response.ok) {
                setSlugCheckState('error');
                setSlugCheckMessage(payload?.error || 'Could not validate URL.');
                return false;
            }
            if (payload?.available) {
                setSlugCheckState('available');
                setSlugCheckMessage('Available');
                setPublishSlug(normalized);
                return true;
            }
            setSlugCheckState('taken');
            setSlugCheckMessage('Already taken');
            return false;
        } catch {
            setSlugCheckState('error');
            setSlugCheckMessage('Could not validate URL.');
            return false;
        }
    };

    const handlePublish = async () => {
        setError(null);
        if (!canSubmit) {
            setError('Complete required fields before publishing.');
            return;
        }
        if (!title.trim()) {
            setError('Title is required.');
            return;
        }
        const slugOk = slugCheckState === 'available' ? true : await checkSlugAvailability();
        if (!slugOk) {
            setError('Use an available URL before publishing.');
            return;
        }
        const accessToken = await getFreshAccessToken();
        if (!accessToken) {
            setError('Sign in to publish.');
            return;
        }

        setIsPublishing(true);
        try {
            const { publishHtml, htmlFileName } = buildPublishHtmlPayload(files, title);
            const htmlFile = new File([publishHtml], htmlFileName, { type: 'text/html' });
            const formData = new FormData();
            formData.append('publish_source', 'studio');
            formData.append('project_id', projectId);
            formData.append('file', htmlFile);
            formData.append('title', title.trim());
            formData.append('author', author.trim());
            formData.append('publish_slug', slugify(publishSlug));
            formData.append('page_slug', pageSlug);
            formData.append('seo_by_page', JSON.stringify(seoByPage));
            formData.append('is_private', String(canUsePrivate ? isPrivate : false));
            formData.append('include_watermark', String(includeWatermark));
            formData.append('share_source_code', String(canUsePrivate ? shareSourceCode : true));
            if (cover) formData.append('cover', cover);
            if (faviconFile) {
                formData.append('seo_favicon', faviconFile);
                formData.append('seo_favicon_page_slug', pageSlug);
            }

            const response = await fetch('/api/marketplace', {
                method: 'POST',
                body: formData,
                headers: { Authorization: `Bearer ${accessToken}` },
            });
            const payload = (await response.json().catch(() => null)) as null | { error?: string; item?: { slug?: string } };
            if (!response.ok) throw new Error(payload?.error || 'Failed to publish.');

            const slug = String(payload?.item?.slug || '').trim();
            if (!slug) throw new Error('Publish succeeded but no listing slug was returned.');
            setResult({ slug });
            setSlugCheckState('available');
            setSlugCheckMessage('Available');
            window.dispatchEvent(new CustomEvent('marketplace:templatesUpdated'));
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Failed to publish.');
        } finally {
            setIsPublishing(false);
        }
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 z-[120]">
            <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
            <div ref={panelRef} tabIndex={-1} className="absolute right-0 top-0 h-full w-full max-w-[420px] border-l border-border bg-[#0f1115] text-foreground flex flex-col outline-none">
                <div className="shrink-0 border-b border-border p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                        <div>
                            <p className="text-sm font-semibold">SHARE YOUR DESIGN</p>
                            <p className="text-xs text-muted-foreground mt-1">This will publish your website and make it shareable via a public URL.</p>
                        </div>
                        <button onClick={onClose} className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted/80 rounded-full" title="Close">
                            <Icons.X size={16} />
                        </button>
                    </div>
                    <div className="space-y-2">
                        <div className="flex items-center gap-2">
                            <input value={publishSlug} onChange={(e) => { setPublishSlug(e.target.value); setSlugCheckState('idle'); setSlugCheckMessage(''); }} className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder="my-project" />
                            <button type="button" onClick={() => void checkSlugAvailability()} disabled={slugCheckState === 'checking'} className="rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium hover:bg-muted/80 disabled:opacity-50">
                                {slugCheckState === 'checking' ? 'Checking...' : 'Check'}
                            </button>
                            <span className="text-xs text-muted-foreground">.aether.build</span>
                        </div>
                        {slugCheckMessage ? <p className={`text-xs ${slugCheckState === 'available' ? 'text-emerald-400' : slugCheckState === 'taken' ? 'text-amber-400' : 'text-red-300'}`}>{slugCheckMessage}</p> : null}
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                        <button type="button" onClick={() => setActiveTab('general')} className={`px-2 py-1 border-b-2 ${activeTab === 'general' ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>General</button>
                        <button type="button" onClick={() => setActiveTab('seo')} className={`px-2 py-1 border-b-2 ${activeTab === 'seo' ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>SEO</button>
                    </div>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                    {isLoadingSettings ? <div className="rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground">Loading publish settings...</div> : null}
                    {result && marketplaceUrl ? <a href={marketplaceUrl} className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 block text-xs text-emerald-200 hover:underline">Published. Open listing.</a> : null}
                    {error ? <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">{error}</div> : null}

                    <div>
                        <label className="block text-xs font-semibold text-muted-foreground mb-2">Page</label>
                        <select value={pageSlug} onChange={(e) => setPageSlug(slugify(e.target.value) || pageOptions[0]?.pageSlug || 'home')} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
                            {pageOptions.map((option) => <option key={option.pageSlug} value={option.pageSlug}>{option.name}</option>)}
                        </select>
                    </div>

                    {activeTab === 'general' ? (
                        <>
                            <div>
                                <label className="block text-xs font-semibold text-muted-foreground mb-2">Title</label>
                                <input value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-muted-foreground mb-2">Preview Image (Required)</label>
                                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => { const file = e.target.files?.[0] ?? null; setCover(file); if (file) setExistingCoverUrl(null); e.target.value = ''; }} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs" />
                                {previewUrl ? <img src={previewUrl} alt="Preview" className="mt-2 w-full rounded-lg border border-border" /> : null}
                            </div>
                        </>
                    ) : null}

                    {activeTab === 'seo' ? (
                        <>
                            <div>
                                <label className="block text-xs font-semibold text-muted-foreground mb-2">Title</label>
                                <input value={currentSeo.title} onChange={(e) => updateCurrentSeo({ title: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-muted-foreground mb-2">Keywords</label>
                                <input value={currentSeo.keywords} onChange={(e) => updateCurrentSeo({ keywords: e.target.value })} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-muted-foreground mb-2">Description</label>
                                <textarea value={currentSeo.description} onChange={(e) => updateCurrentSeo({ description: e.target.value })} className="w-full min-h-[90px] rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-muted-foreground mb-2">Favicon</label>
                                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => { setFaviconFile(e.target.files?.[0] ?? null); e.target.value = ''; }} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs" />
                            </div>
                        </>
                    ) : null}

                    <div className="rounded-xl border border-border bg-card p-3 space-y-2">
                        <label className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={isPrivate} disabled={!canUsePrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
                            <span className={!canUsePrivate ? 'text-muted-foreground' : 'text-foreground'}>Make this private {!canUsePrivate ? '(PRO)' : ''}</span>
                        </label>
                        <label className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={includeWatermark} onChange={(e) => setIncludeWatermark(e.target.checked)} />
                            <span>Include Aura watermark</span>
                        </label>
                        <label className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={shareSourceCode} disabled={!canUsePrivate} onChange={(e) => setShareSourceCode(e.target.checked)} />
                            <span className={!canUsePrivate ? 'text-muted-foreground' : 'text-foreground'}>
                                Share source code (Remixable) {!canUsePrivate ? '(PRO)' : ''}
                            </span>
                        </label>
                    </div>
                </div>

                <div className="shrink-0 border-t border-border p-4">
                    <button onClick={handlePublish} disabled={!canSubmit} className="w-full rounded-lg bg-primary py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center justify-center gap-2">
                        {isPublishing ? <><Icons.Loader2 size={15} className="animate-spin" />Publishing...</> : <><Icons.Globe size={15} />Publish</>}
                    </button>
                </div>
            </div>
        </div>
    );
}
