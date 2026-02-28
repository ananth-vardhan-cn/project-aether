"use client";

/* eslint-disable @next/next/no-img-element */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ChatAttachment, File, Project } from '../../types';
import { Icons } from '../ui/Icons';
import { imageAssets, type ImageAsset } from '@/lib/images-data';
import type { ComponentDetail, ComponentSummary } from '@/lib/components-types';
import type { MarketplaceTemplate, TemplateManifest } from '@/lib/marketplace-types';
import { generateSnippets, type CodeSnippet } from '../../lib/snippets';
import { isSupabaseConfigured } from '../../lib/supabase';
import { getClientAuthSession } from '../../lib/clientAuthSession';
import { getPromptLimits } from '../../lib/sanitize';
import { CodeBlock, type CodeBlockLanguage } from '@/components/ui/code-block';

export type MentionSource = 'components' | 'templates' | 'assets' | 'snippets' | 'chats';

const MAX_RESULTS = 120;
// Keep inserted reference payloads bounded by the overall context limit.
const MAX_REFERENCE_CHARS = getPromptLimits().maxContextLength;
const MENTION_CACHE_TTL_MS = 2 * 60 * 1000;

type TimedCacheEntry<T> = {
    value: T;
    expiresAt: number;
};

let componentsCache: TimedCacheEntry<ComponentSummary[]> | null = null;
let templatesCache: TimedCacheEntry<MarketplaceTemplate[]> | null = null;
const componentDetailCache = new Map<string, TimedCacheEntry<ComponentDetail>>();
const templateManifestCache = new Map<string, TimedCacheEntry<TemplateManifest>>();
const templateEntryCache = new Map<string, TimedCacheEntry<{ path: string; content: string }>>();

function getCachedValue<T>(entry: TimedCacheEntry<T> | null | undefined): T | null {
    if (!entry) return null;
    if (entry.expiresAt <= Date.now()) return null;
    return entry.value;
}

function putCachedValue<T>(value: T): TimedCacheEntry<T> {
    return {
        value,
        expiresAt: Date.now() + MENTION_CACHE_TTL_MS,
    };
}

export type MentionDraftAttachment = {
    name: string;
    mimeType: string;
    size: number;
    url: string;
    kind: 'image' | 'file';
    text?: string;
    ref?: ChatAttachment['ref'];
};

type MentionMenuProps = {
    open: boolean;
    onSelect: (source: MentionSource) => void;
    onClose: () => void;
    anchorRect?: DOMRect | null;
};

export function MentionMenu({ open, onSelect, onClose, anchorRect }: MentionMenuProps) {
    const ref = useRef<HTMLDivElement | null>(null);
    const [menuHeight, setMenuHeight] = useState(0);

    useEffect(() => {
        if (!open) return;
        const el = ref.current;
        if (!el) return;
        setMenuHeight(el.offsetHeight);
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        const onMouseDown = (e: MouseEvent) => {
            const el = ref.current;
            if (!el) return;
            if (e.target instanceof Node && !el.contains(e.target)) onClose();
        };
        document.addEventListener('keydown', onKeyDown);
        document.addEventListener('mousedown', onMouseDown);
        return () => {
            document.removeEventListener('keydown', onKeyDown);
            document.removeEventListener('mousedown', onMouseDown);
        };
    }, [onClose, open]);

    if (!open) return null;

    const itemClass = 'w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2 text-sm text-popover-foreground hover:bg-muted micro';
    const leftClass = 'flex items-center gap-2 min-w-0';
    const iconClass = 'text-muted-foreground';

    const menuWidth = 280;
    const padding = 12;
    const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 0;
    const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 0;
    const left = anchorRect
        ? Math.min(Math.max(anchorRect.left, padding), Math.max(padding, viewportWidth - menuWidth - padding))
        : padding;
    const preferredTop = anchorRect ? anchorRect.top - menuHeight - 8 : padding;
    const fallbackTop = anchorRect ? anchorRect.bottom + 8 : padding;
    const top = preferredTop > padding
        ? preferredTop
        : Math.min(fallbackTop, Math.max(padding, viewportHeight - menuHeight - padding));

    const menu = (
        <div
            ref={ref}
            style={{ position: 'fixed', top, left, width: menuWidth }}
            className='z-[220] rounded-2xl border border-border bg-popover/95 text-popover-foreground backdrop-blur-xl shadow-xl p-2'
            role='menu'
            aria-label='Insert menu'
        >
            <button type='button' className={itemClass} onClick={() => onSelect('components')} role='menuitem'>
                <span className={leftClass}>
                    <Icons.Box size={16} className={iconClass} />
                    <span className='truncate font-medium'>Components</span>
                </span>
                <Icons.ChevronRight size={16} className='text-muted-foreground' />
            </button>
            <button type='button' className={itemClass} onClick={() => onSelect('templates')} role='menuitem'>
                <span className={leftClass}>
                    <Icons.Layout size={16} className={iconClass} />
                    <span className='truncate font-medium'>Templates</span>
                </span>
                <Icons.ChevronRight size={16} className='text-muted-foreground' />
            </button>
            <button type='button' className={itemClass} onClick={() => onSelect('assets')} role='menuitem'>
                <span className={leftClass}>
                    <Icons.Image size={16} className={iconClass} />
                    <span className='truncate font-medium'>Assets</span>
                </span>
                <Icons.ChevronRight size={16} className='text-muted-foreground' />
            </button>
            <button type='button' className={itemClass} onClick={() => onSelect('snippets')} role='menuitem'>
                <span className={leftClass}>
                    <Icons.Code size={16} className={iconClass} />
                    <span className='truncate font-medium'>Code Snippets</span>
                </span>
                <Icons.ChevronRight size={16} className='text-muted-foreground' />
            </button>
            <button type='button' className={itemClass} onClick={() => onSelect('chats')} role='menuitem'>
                <span className={leftClass}>
                    <Icons.History size={16} className={iconClass} />
                    <span className='truncate font-medium'>Chats</span>
                </span>
                <Icons.ChevronRight size={16} className='text-muted-foreground' />
            </button>
        </div>
    );

    if (typeof document === 'undefined') return menu;
    return createPortal(menu, document.body);
}

type PickerProps = {
    source: MentionSource;
    onClose: () => void;
    onBack?: () => void;
    onInsert: (attachment: MentionDraftAttachment) => void;
    projects?: Project[];
    currentFiles?: File[];
};

type PickerTab = 'preview' | 'code' | 'chat';
type TemplateCodeView = 'main' | 'manifest';

function formatBytes(bytes: unknown) {
    const value = typeof bytes === 'number' ? bytes : Number(bytes);
    if (!Number.isFinite(value) || value <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const idx = Math.min(units.length - 1, Math.floor(Math.log(value) / Math.log(1024)));
    const scaled = value / Math.pow(1024, idx);
    return `${scaled.toFixed(scaled >= 10 || idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function toCodeLanguage(type?: string): CodeBlockLanguage {
    if (type === 'html') return 'html';
    if (type === 'css') return 'css';
    if (type === 'javascript') return 'javascript';
    if (type === 'typescript') return 'typescript';
    if (type === 'json') return 'json';
    if (type === 'js') return 'javascript';
    return 'text';
}

function truncateForPrompt(text: string, maxChars: number) {
    const raw = String(text || '');
    if (raw.length <= maxChars) return raw;
    return `${raw.slice(0, maxChars)}\n\n[...truncated ${raw.length - maxChars} chars...]`;
}

function utf8ByteLength(text: string) {
    const raw = String(text || '');
    try {
        return new TextEncoder().encode(raw).length;
    } catch {
        // Fallback: close enough for ASCII-heavy payloads.
        return raw.length;
    }
}

function getChatFiles(project: Project) {
    return Array.isArray(project?.files) ? project.files : [];
}

function getChatTotalBytes(project: Project) {
    const files = getChatFiles(project);
    if (files.length) {
        return files.reduce((sum, file) => sum + utf8ByteLength(file.content || ''), 0);
    }
    if (project?.previewCode) {
        return utf8ByteLength(project.previewCode);
    }
    return 0;
}

function capResults<T>(items: T[]) {
    return items.length > MAX_RESULTS ? items.slice(0, MAX_RESULTS) : items;
}

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
    const res = await fetch(url, {
        signal,
        headers: { 'Accept': 'application/json' },
        cache: 'no-store',
    });
    if (!res.ok) {
        throw new Error(`Request failed (${res.status})`);
    }
    return res.json() as Promise<T>;
}

export function MentionPickerModal({ source, onClose, onBack, onInsert, projects = [], currentFiles = [] }: PickerProps) {
    const [query, setQuery] = useState('');
    const [tab, setTab] = useState<PickerTab>(source === 'snippets' ? 'code' : 'preview');
    const [templateCodeView, setTemplateCodeView] = useState<TemplateCodeView>('main');
    const [chatCodeFileName, setChatCodeFileName] = useState<string>('');
    const [selectedId, setSelectedId] = useState<string>('');
    const [loading, setLoading] = useState(false);
    const [itemsLoading, setItemsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [templatesReloadToken, setTemplatesReloadToken] = useState(0);

    const [components, setComponents] = useState<ComponentSummary[]>([]);
    const [templates, setTemplates] = useState<MarketplaceTemplate[]>([]);

    const [codeLoading, setCodeLoading] = useState(false);
    const [componentDetail, setComponentDetail] = useState<ComponentDetail | null>(null);
    const [templateManifest, setTemplateManifest] = useState<TemplateManifest | null>(null);
    const [templateEntry, setTemplateEntry] = useState<{ path: string; content: string } | null>(null);

    const snippets = useMemo(() => {
        if (!currentFiles?.length) return [] as CodeSnippet[];
        try {
            return generateSnippets(currentFiles, { includeSections: true });
        } catch {
            return [] as CodeSnippet[];
        }
    }, [currentFiles]);

    useEffect(() => {
        setQuery('');
        setSelectedId('');
        setTab(source === 'snippets' ? 'code' : 'preview');
        setTemplateCodeView('main');
        setChatCodeFileName('');
        setError(null);
        setCodeLoading(false);
        setComponentDetail(null);
        setTemplateManifest(null);
        setTemplateEntry(null);
    }, [source]);

    useEffect(() => {
        setTemplateCodeView('main');
        setChatCodeFileName('');
    }, [selectedId]);

    useEffect(() => {
        if (source !== 'chats') return;
        if (!selectedId) return;

        const project = projects.find((p) => p.id === selectedId) ?? null;
        const files = Array.isArray(project?.files) ? project!.files : [];
        if (!files.length) return;

        const defaultName = (() => {
            const exact = files.find((f) => (f.name || '').toLowerCase() === 'index.html');
            if (exact) return exact.name;
            const firstHtml = files.find((f) => (f.name || '').toLowerCase().endsWith('.html'));
            return (firstHtml || files[0]).name;
        })();

        setChatCodeFileName(defaultName);
    }, [projects, selectedId, source]);

    useEffect(() => {
        if (!selectedId) {
            setComponentDetail(null);
            setTemplateManifest(null);
            setTemplateEntry(null);
            return;
        }

        const shouldLoadComponent = source === 'components' && tab === 'code';
        const shouldLoadTemplate = source === 'templates' && (tab === 'code' || tab === 'preview');
        if (!shouldLoadComponent && !shouldLoadTemplate) return;

        const controller = new AbortController();
        const run = async () => {
            let servedFromCache = false;
            let cachedTemplateManifest: TemplateManifest | null = null;
            if (source === 'components') {
                const cachedDetail = getCachedValue(componentDetailCache.get(selectedId));
                if (cachedDetail) {
                    setComponentDetail(cachedDetail);
                    servedFromCache = true;
                }
            }
            if (source === 'templates') {
                cachedTemplateManifest = getCachedValue(templateManifestCache.get(selectedId));
                if (cachedTemplateManifest) {
                    setTemplateManifest(cachedTemplateManifest);
                    if (cachedTemplateManifest.entryPath) {
                        const cachedEntry = getCachedValue(templateEntryCache.get(selectedId));
                        if (cachedEntry && cachedEntry.path === cachedTemplateManifest.entryPath) {
                            setTemplateEntry(cachedEntry);
                            servedFromCache = true;
                        } else {
                            setTemplateEntry(null);
                            servedFromCache = false;
                        }
                    } else {
                        setTemplateEntry(null);
                        servedFromCache = true;
                    }
                }
            }

            setCodeLoading(!servedFromCache);
            setError(null);
            try {
                if (source === 'components') {
                    if (servedFromCache) return;
                    const data = await fetchJson<{ item: ComponentDetail }>(`/api/components/${encodeURIComponent(selectedId)}`, controller.signal);
                    const item = data.item || null;
                    setComponentDetail(item);
                    if (item) {
                        componentDetailCache.set(selectedId, putCachedValue(item));
                    }
                }

                if (source === 'templates') {
                    if (servedFromCache) return;
                    const manifest = cachedTemplateManifest ?? await fetchJson<TemplateManifest>(`/api/marketplace/${encodeURIComponent(selectedId)}/manifest`, controller.signal);
                    setTemplateManifest(manifest || null);
                    if (manifest && !cachedTemplateManifest) {
                        templateManifestCache.set(selectedId, putCachedValue(manifest));
                    }
                    setTemplateEntry(null);
                    if (manifest?.entryPath) {
                        try {
                            const file = await fetchJson<{ content?: string; binary?: boolean }>(`/api/marketplace/${encodeURIComponent(selectedId)}/file?path=${encodeURIComponent(manifest.entryPath)}`, controller.signal);
                            if (file?.content) {
                                const entry = { path: manifest.entryPath, content: file.content };
                                setTemplateEntry(entry);
                                templateEntryCache.set(selectedId, putCachedValue(entry));
                            }
                        } catch {
                            // ignore
                        }
                    }
                }
            } catch (e: unknown) {
                setError(e instanceof Error ? e.message : 'Failed to load code.');
            } finally {
                setCodeLoading(false);
            }
        };

        void run();
        return () => controller.abort();
    }, [selectedId, source, tab]);

    useEffect(() => {
        const controller = new AbortController();
        const load = async () => {
            setError(null);
            if (source === 'components') {
                const cached = getCachedValue(componentsCache);
                if (cached) {
                    setComponents(cached);
                }
                setItemsLoading(!cached);
                try {
                    const data = await fetchJson<{ items: ComponentSummary[] }>('/api/components', controller.signal);
                    const items = Array.isArray(data.items) ? data.items : [];
                    setComponents(items);
                    componentsCache = putCachedValue(items);
                } catch (e: unknown) {
                    if (!cached) {
                        setError(e instanceof Error ? e.message : 'Failed to load components.');
                    }
                } finally {
                    setItemsLoading(false);
                }
            }
            if (source === 'templates') {
                const cached = getCachedValue(templatesCache);
                if (cached) {
                    setTemplates(cached);
                }
                setItemsLoading(!cached);
                try {
                    const data = await fetchJson<{ items: MarketplaceTemplate[] }>('/api/marketplace', controller.signal);
                    const items = Array.isArray(data.items) ? data.items : [];
                    setTemplates(items);
                    templatesCache = putCachedValue(items);
                } catch (e: unknown) {
                    if (!cached) {
                        setError(e instanceof Error ? e.message : 'Failed to load templates.');
                    }
                } finally {
                    setItemsLoading(false);
                }
            }
        };
        void load();
        return () => controller.abort();
    }, [source, templatesReloadToken]);

    useEffect(() => {
        if (source !== 'templates') return;

        const trigger = () => setTemplatesReloadToken((t) => t + 1);
        const onVisibility = () => {
            if (!document.hidden) trigger();
        };

        window.addEventListener('focus', trigger);
        window.addEventListener('marketplace:templatesUpdated', trigger as EventListener);
        document.addEventListener('visibilitychange', onVisibility);

        return () => {
            window.removeEventListener('focus', trigger);
            window.removeEventListener('marketplace:templatesUpdated', trigger as EventListener);
            document.removeEventListener('visibilitychange', onVisibility);
        };
    }, [source]);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose();
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [onClose]);

    const availableTabs: PickerTab[] = useMemo(() => {
        if (source === 'assets') return ['preview'];
        if (source === 'snippets') return ['code'];
        if (source === 'chats') return ['preview', 'code', 'chat'];
        return ['preview', 'code'];
    }, [source]);

    useEffect(() => {
        if (!availableTabs.includes(tab)) setTab(availableTabs[0]);
    }, [availableTabs, tab]);

    const title = source === 'components'
        ? 'Components'
        : source === 'templates'
            ? 'Templates'
            : source === 'assets'
                ? 'Assets'
                : source === 'snippets'
                    ? 'Code Snippets'
                    : 'Chats';

    const placeholder = source === 'components'
        ? 'Search components...'
        : source === 'templates'
            ? 'Search templates...'
            : source === 'assets'
                ? 'Search assets...'
                : source === 'snippets'
                    ? 'Search code snippets...'
                    : 'Search chats...';

    const filteredAssets = useMemo(() => {
        const q = query.trim().toLowerCase();
        const all = imageAssets as ImageAsset[];
        if (!q) return all;
        return all.filter((a) => {
            const hay = `${a.title} ${a.tags.join(' ')}`.toLowerCase();
            return hay.includes(q);
        });
    }, [query]);

    const filteredComponents = useMemo(() => {
        const q = query.trim().toLowerCase();
        const all = components;
        if (!q) return all;
        return all.filter((c) => {
            const hay = `${c.title} ${c.description} ${c.tags.join(' ')} ${c.category}`.toLowerCase();
            return hay.includes(q);
        });
    }, [components, query]);

    const filteredTemplates = useMemo(() => {
        const q = query.trim().toLowerCase();
        const all = templates;
        if (!q) return all;
        return all.filter((t) => {
            const hay = `${t.name} ${t.description || ''} ${t.author || ''} ${t.slug}`.toLowerCase();
            return hay.includes(q);
        });
    }, [query, templates]);

    const filteredSnippets = useMemo(() => {
        const q = query.trim().toLowerCase();
        const all = snippets;
        if (!q) return all;
        return all.filter((s) => {
            const hay = `${s.title} ${s.description} ${s.tags.join(' ')} ${s.kind} ${s.page || ''}`.toLowerCase();
            return hay.includes(q);
        });
    }, [query, snippets]);

    const filteredChats = useMemo(() => {
        const q = query.trim().toLowerCase();
        const all = projects.filter((p) => {
            const files = Array.isArray(p.files) ? p.files : [];
            return files.length > 0 || Boolean(p.previewCode);
        });
        if (!q) return all;
        return all.filter((p) => {
            const hay = `${p.name} ${p.id}`.toLowerCase();
            return hay.includes(q);
        });
    }, [projects, query]);

    const limitedAssets = useMemo(() => capResults(filteredAssets), [filteredAssets]);
    const limitedComponents = useMemo(() => capResults(filteredComponents), [filteredComponents]);
    const limitedTemplates = useMemo(() => capResults(filteredTemplates), [filteredTemplates]);
    const limitedSnippets = useMemo(() => capResults(filteredSnippets), [filteredSnippets]);
    const limitedChats = useMemo(() => capResults(filteredChats), [filteredChats]);

    const selected = useMemo(() => {
        if (!selectedId) return null;
        if (source === 'assets') return limitedAssets.find((a) => a.id === selectedId) ?? null;
        if (source === 'components') return limitedComponents.find((c) => c.slug === selectedId) ?? null;
        if (source === 'templates') return limitedTemplates.find((t) => t.slug === selectedId) ?? null;
        if (source === 'snippets') return limitedSnippets.find((s) => s.id === selectedId) ?? null;
        return limitedChats.find((p) => p.id === selectedId) ?? null;
    }, [limitedAssets, limitedChats, limitedComponents, limitedSnippets, limitedTemplates, selectedId, source]);

    const handleInsert = async () => {
        if (!selected) return;
        setLoading(true);
        setError(null);

        try {
            if (source === 'assets') {
                const asset = selected as ImageAsset;
                onInsert({
                    name: `Asset: ${asset.title}`,
                    mimeType: 'image/jpeg',
                    size: 0,
                    url: asset.src,
                    kind: 'image',
                    ref: { type: 'asset', id: asset.id, url: asset.src },
                });
                setSelectedId('');
                return;
            }

            if (source === 'snippets') {
                const snip = selected as CodeSnippet;
                const fenced = `\n\n\`\`\`${snip.kind === 'css' ? 'css' : snip.kind === 'html' ? 'html' : 'tsx'}\n${truncateForPrompt(snip.code, MAX_REFERENCE_CHARS)}\n\`\`\`\n`;
                const raw = [
                    `Snippet: ${snip.title}`,
                    snip.page ? `From: ${snip.page}` : '',
                    snip.description ? `Notes: ${snip.description}` : '',
                    snip.tags?.length ? `Tags: ${snip.tags.join(', ')}` : '',
                    fenced.trimEnd(),
                ].filter(Boolean).join('\n');
                const text = truncateForPrompt(raw, MAX_REFERENCE_CHARS);
                onInsert({
                    name: `Snippet: ${snip.title}`,
                    mimeType: 'text/plain',
                    size: utf8ByteLength(text),
                    url: 'about:blank',
                    kind: 'file',
                    text,
                    ref: { type: 'snippet', id: snip.id },
                });
                setSelectedId('');
                return;
            }

            if (source === 'chats') {
                const project = selected as Project;
                const files = Array.isArray(project.files) ? project.files : [];

                const defaultFileName = (() => {
                    if (!files.length) return '';
                    const exact = files.find((f) => (f.name || '').toLowerCase() === 'index.html');
                    if (exact) return exact.name;
                    const firstHtml = files.find((f) => (f.name || '').toLowerCase().endsWith('.html'));
                    return (firstHtml || files[0]).name;
                })();

                const activeFileName = files.some((f) => f.name === chatCodeFileName)
                    ? chatCodeFileName
                    : defaultFileName;
                const activeFile = files.find((f) => f.name === activeFileName) ?? null;

                const fenceLang = (() => {
                    const name = (activeFile?.name || '').toLowerCase();
                    if (name.endsWith('.tsx')) return 'tsx';
                    if (name.endsWith('.ts')) return 'ts';
                    if (name.endsWith('.jsx')) return 'jsx';
                    if (name.endsWith('.js')) return 'js';
                    if (name.endsWith('.css')) return 'css';
                    if (name.endsWith('.json')) return 'json';
                    if (name.endsWith('.html') || name.endsWith('.htm')) return 'html';
                    return '';
                })();

                const header = [
                    `Chat: ${project.name}`,
                    `Project ID: ${project.id}`,
                    `Last Modified: ${new Date(project.lastModified).toISOString()}`,
                    '',
                    `Files (${files.length}):`,
                    ...(files.slice(0, 18).map((f) => `- ${f.name}`)),
                    ...(files.length > 18 ? ['- ...'] : []),
                    '',
                ].join('\n').trimEnd();

                const remaining = Math.max(200, MAX_REFERENCE_CHARS - header.length - 120);
                const code = activeFile?.content
                    ? truncateForPrompt(String(activeFile.content || ''), remaining)
                    : '';

                const raw = [
                    header,
                    activeFile?.name ? `Selected file: ${activeFile.name}` : 'Selected file: (none)',
                    activeFile?.name
                        ? `\n\`\`\`${fenceLang}\n${code}\n\`\`\`\n`.trimEnd()
                        : 'No files found in this project.',
                ].join('\n');
                const text = truncateForPrompt(raw, MAX_REFERENCE_CHARS);
                onInsert({
                    name: `App code: ${project.name}`,
                    mimeType: 'text/plain',
                    size: utf8ByteLength(text),
                    url: 'about:blank',
                    kind: 'file',
                    text,
                    ref: { type: 'chat', id: project.id },
                });
                setSelectedId('');
                return;
            }

            if (source === 'components') {
                const summary = selected as ComponentSummary;
                let detailItem: ComponentDetail | null = null;
                if (tab === 'code') {
                    detailItem = getCachedValue(componentDetailCache.get(summary.slug));
                    if (!detailItem) {
                        const detail = await fetchJson<{ item: ComponentDetail }>(`/api/components/${encodeURIComponent(summary.slug)}`);
                        detailItem = detail.item || null;
                        if (detailItem) {
                            componentDetailCache.set(summary.slug, putCachedValue(detailItem));
                        }
                    }
                }

                const metaLines = [
                    `Component: ${summary.title}`,
                    `Slug: ${summary.slug}`,
                    summary.category ? `Category: ${summary.category}` : '',
                    summary.tags?.length ? `Tags: ${summary.tags.join(', ')}` : '',
                    summary.description ? `Description: ${summary.description}` : '',
                    `URL: /components/${summary.slug}`,
                ].filter(Boolean);

                let body = metaLines.join('\n');
                if (tab === 'code' && detailItem?.code) {
                    body += `\n\n\`\`\`tsx\n${detailItem.code}\n\`\`\``;
                }

                const text = truncateForPrompt(body, MAX_REFERENCE_CHARS);
                onInsert({
                    name: `Component: ${summary.title}`,
                    mimeType: 'text/plain',
                    size: utf8ByteLength(text),
                    url: `/components/${summary.slug}`,
                    kind: 'file',
                    text,
                    ref: { type: 'component', id: summary.slug, url: `/components/${summary.slug}` },
                });
                void (async () => {
                    try {
                        let accessToken: string | null = null;
                        if (isSupabaseConfigured) {
                            const authSession = await getClientAuthSession();
                            accessToken = authSession.accessToken;
                        }
                        await fetch(`/api/components/${encodeURIComponent(summary.slug)}/remix`, {
                            method: 'POST',
                            cache: 'no-store',
                            keepalive: true,
                            headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
                        });
                    } catch {
                        // Best effort analytics only.
                    }
                })();
                setSelectedId('');
                return;
            }

            if (source === 'templates') {
                const t = selected as MarketplaceTemplate;
                const templateSizeBytes = Number(t.sizeBytes);
                const templateFileCount = Number(t.fileCount);

                const metaLines = [
                    `Template: ${t.name}`,
                    `Slug: ${t.slug}`,
                    t.author ? `Author: ${t.author}` : '',
                    t.description ? `Description: ${t.description}` : '',
                    `Updated: ${t.updatedAt}`,
                    `Files: ${Number.isFinite(templateFileCount) ? templateFileCount : t.fileCount} (${formatBytes(templateSizeBytes)})`,
                    `URL: /marketplace/${t.slug}`,
                ].filter(Boolean);

                let body = metaLines.join('\n');
                if (tab === 'preview') {
                    body += `\nPreview: /api/marketplace/${t.slug}/preview`;
                }

                let manifest = getCachedValue(templateManifestCache.get(t.slug));
                if (!manifest) {
                    manifest = await fetchJson<TemplateManifest>(`/api/marketplace/${encodeURIComponent(t.slug)}/manifest`);
                    templateManifestCache.set(t.slug, putCachedValue(manifest));
                }
                if (tab === 'code') {
                    const manifestText = JSON.stringify(manifest, null, 2);
                    const remainingForManifest = Math.max(200, MAX_REFERENCE_CHARS - body.length - 120);
                    const manifestSnippet = truncateForPrompt(manifestText, remainingForManifest);
                    body += `\n\n\`\`\`json\n${manifestSnippet}\n\`\`\``;
                }

                if (manifest.entryPath) {
                    try {
                        let entry = getCachedValue(templateEntryCache.get(t.slug));
                        if (!entry || entry.path !== manifest.entryPath) {
                            const file = await fetchJson<{ content?: string; binary?: boolean }>(`/api/marketplace/${encodeURIComponent(t.slug)}/file?path=${encodeURIComponent(manifest.entryPath)}`);
                            if (file?.content) {
                                entry = { path: manifest.entryPath, content: file.content };
                                templateEntryCache.set(t.slug, putCachedValue(entry));
                            }
                        }
                        if (entry?.content) {
                            const remainingForEntry = Math.max(200, MAX_REFERENCE_CHARS - body.length - 120);
                            const entrySnippet = truncateForPrompt(entry.content, remainingForEntry);
                            body += `\n\nEntry (${manifest.entryPath}):\n\`\`\`html\n${entrySnippet}\n\`\`\``;
                        }
                    } catch {
                        // ignore
                    }
                }

                const text = truncateForPrompt(body, MAX_REFERENCE_CHARS);
                const displaySize = utf8ByteLength(text);
                onInsert({
                    name: `Template: ${t.name}`,
                    mimeType: 'text/plain',
                    size: displaySize,
                    url: `/marketplace/${t.slug}`,
                    kind: 'file',
                    text,
                    ref: { type: 'template', id: t.slug, url: `/marketplace/${t.slug}` },
                });
                setSelectedId('');
                return;
            }
        } catch (e: unknown) {
            setError(e instanceof Error ? e.message : 'Failed to insert.');
        } finally {
            setLoading(false);
        }
    };

    const leftList = (() => {
        const rowBase = 'w-full flex items-center gap-3 rounded-xl px-3 py-2 text-left hover:bg-muted micro';
        const selectedClass = 'bg-muted';

        if (source === 'assets') {
            return limitedAssets.map((a) => (
                <button
                    key={a.id}
                    type='button'
                    onClick={() => setSelectedId(a.id)}
                    className={`${rowBase} ${selectedId === a.id ? selectedClass : ''}`}
                >
                    <img src={a.src} alt={a.title} className='h-10 w-10 rounded-lg object-cover border border-border' />
                    <div className='min-w-0 flex-1'>
                        <div className='truncate text-sm font-medium text-foreground'>{a.title}</div>
                        <div className='truncate text-[11px] text-muted-foreground'>{a.tags.slice(0, 3).join(' • ')}</div>
                    </div>
                </button>
            ));
        }

        if (source === 'components') {
            return limitedComponents.map((c) => (
                <button
                    key={c.slug}
                    type='button'
                    onClick={() => setSelectedId(c.slug)}
                    className={`${rowBase} ${selectedId === c.slug ? selectedClass : ''}`}
                >
                    <div className='h-10 w-10 rounded-lg overflow-hidden border border-border bg-muted'>
                        <img src={`/api/components/${c.slug}/thumb`} alt={c.title} className='h-full w-full object-cover' />
                    </div>
                    <div className='min-w-0 flex-1'>
                        <div className='truncate text-sm font-medium text-foreground flex items-center gap-2'>
                            <span className='truncate'>{c.title}</span>
                            {c.premium ? (
                                <span className='shrink-0 text-[10px] px-1.5 py-0.5 rounded-full bg-primary/10 text-primary'>PRO</span>
                            ) : null}
                        </div>
                        <div className='truncate text-[11px] text-muted-foreground'>{c.category}{c.tags?.length ? ` • ${c.tags[0]}` : ''}</div>
                    </div>
                </button>
            ));
        }

        if (source === 'templates') {
            return limitedTemplates.map((t) => (
                <button
                    key={t.slug}
                    type='button'
                    onClick={() => setSelectedId(t.slug)}
                    className={`${rowBase} ${selectedId === t.slug ? selectedClass : ''}`}
                >
                    <div className='h-10 w-10 rounded-lg overflow-hidden border border-border bg-muted'>
                        {t.coverImage ? (
                            <img
                                src={(t.coverImage.startsWith('http') || t.coverImage.startsWith('/'))
                                    ? t.coverImage
                                    : `/api/marketplace/${t.slug}/media/${t.coverImage}`}
                                alt={t.name}
                                className='h-full w-full object-cover'
                            />
                        ) : null}
                    </div>
                    <div className='min-w-0 flex-1'>
                        <div className='truncate text-sm font-medium text-foreground'>{t.name}</div>
                        <div className='truncate text-[11px] text-muted-foreground'>{formatBytes(t.sizeBytes)} • {t.fileCount} files</div>
                    </div>
                </button>
            ));
        }

        if (source === 'snippets') {
            return limitedSnippets.map((s) => (
                <button
                    key={s.id}
                    type='button'
                    onClick={() => setSelectedId(s.id)}
                    className={`${rowBase} ${selectedId === s.id ? selectedClass : ''}`}
                >
                    <div className='h-10 w-10 rounded-lg border border-border bg-muted flex items-center justify-center'>
                        <Icons.FileCode size={16} className='text-muted-foreground' />
                    </div>
                    <div className='min-w-0 flex-1'>
                        <div className='truncate text-sm font-medium text-foreground'>{s.title}</div>
                        <div className='truncate text-[11px] text-muted-foreground'>{s.page ? `${s.page} • ` : ''}{s.kind.toUpperCase()}</div>
                    </div>
                </button>
            ));
        }

        return limitedChats.map((p) => (
            <button
                key={p.id}
                type='button'
                onClick={() => setSelectedId(p.id)}
                className={`${rowBase} ${selectedId === p.id ? selectedClass : ''}`}
            >
                <div className='h-10 w-10 rounded-lg border border-border bg-muted flex items-center justify-center'>
                    <Icons.PanelRight size={16} className='text-muted-foreground' />
                </div>
                <div className='min-w-0 flex-1'>
                    <div className='truncate text-sm font-medium text-foreground'>{p.name}</div>
                    <div className='truncate text-[11px] text-muted-foreground'>
                        {new Date(p.lastModified).toLocaleDateString()}{' \u2022 '}{formatBytes(getChatTotalBytes(p))}
                    </div>
                </div>
            </button>
        ));
    })();

    const rightPane = (() => {
        if (!selected) {
            return (
                <div className='h-full w-full flex items-center justify-center text-sm text-muted-foreground'>
                    Select an item to preview.
                </div>
            );
        }

        if (source === 'assets') {
            const a = selected as ImageAsset;
            return (
                <div className='h-full w-full p-4'>
                    <div className='h-full w-full rounded-2xl border border-border bg-card/20 shadow-sm overflow-hidden flex items-center justify-center'>
                        <img src={a.src} alt={a.title} className='h-full w-full object-contain' />
                    </div>
                </div>
            );
        }

        if (source === 'templates') {
            const t = selected as MarketplaceTemplate;
            if (tab === 'preview') {
                const imagePath = (t.coverImage || t.screenshots?.[0] || '').trim();
                const imageSrc = imagePath
                    ? (imagePath.startsWith('http') || imagePath.startsWith('/'))
                        ? imagePath
                        : `/api/marketplace/${encodeURIComponent(t.slug)}/media/${encodeURIComponent(imagePath)}`
                    : null;
                return (
                    <div className='h-full w-full p-4 overflow-hidden flex flex-col'>
                        <div className='text-sm font-semibold text-foreground mb-3 flex items-center justify-between gap-3'>
                            <span className='truncate'>{t.name}</span>
                            <a
                                href={`/marketplace/${encodeURIComponent(t.slug)}`}
                                target='_blank'
                                rel='noreferrer'
                                className='text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 shrink-0'
                                title='Open template'
                            >
                                Open
                                <Icons.ExternalLink size={12} />
                            </a>
                        </div>
                        <div className='flex-1 min-h-0 overflow-hidden rounded-2xl border border-border bg-muted'>
                            {imageSrc ? (
                                <img
                                    src={imageSrc}
                                    alt={`${t.name} preview`}
                                    className='h-full w-full object-cover object-top'
                                    loading='eager'
                                    decoding='async'
                                />
                            ) : (
                                <div className='h-full w-full grid place-items-center text-sm text-muted-foreground'>
                                    No preview image
                                </div>
                            )}
                        </div>
                    </div>
                );
            }

            const mainTitle = templateEntry?.path ? `Main: ${templateEntry.path}` : 'Main';
            const showMain = templateCodeView === 'main';
            const mainCode = templateEntry?.content ? templateEntry.content : '';
            const manifestCode = templateManifest ? JSON.stringify(templateManifest, null, 2) : '';

            return (
                <div className='h-full w-full p-4 overflow-hidden flex flex-col'>
                    <div className='flex items-center justify-between mb-3 gap-3'>
                        <div className='min-w-0'>
                            <div className='truncate text-sm font-semibold text-foreground'>{showMain ? mainTitle : 'Manifest'}</div>
                            <div className='truncate text-[11px] text-muted-foreground'>{t.slug}</div>
                        </div>

                        <div className='flex items-center gap-2'>
                            <div className='flex items-center rounded-xl bg-muted border border-border overflow-hidden'>
                                <button
                                    type='button'
                                    onClick={() => setTemplateCodeView('main')}
                                    className={`px-3 py-1.5 text-xs font-medium micro ${templateCodeView === 'main' ? 'bg-background/60 text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                                >
                                    Main
                                </button>
                                <button
                                    type='button'
                                    onClick={() => setTemplateCodeView('manifest')}
                                    className={`px-3 py-1.5 text-xs font-medium micro ${templateCodeView === 'manifest' ? 'bg-background/60 text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                                >
                                    Manifest
                                </button>
                            </div>
                            {codeLoading ? <Icons.Loader2 size={16} className='animate-spin text-muted-foreground' /> : null}
                        </div>
                    </div>

                    <div className='flex-1 min-h-0'>
                        <CodeBlock
                            code={showMain
                                ? (mainCode || 'Main file not found for this template.')
                                : (manifestCode || 'Manifest not loaded yet.')}
                            language={showMain ? 'html' : 'json'}
                            wrapLongLines={false}
                        />
                    </div>
                </div>
            );
        }

        if (source === 'components') {
            const c = selected as ComponentSummary;
            if (tab === 'preview') {
                return (
                    <div className='h-full w-full p-4'>
                        <div className='text-sm font-semibold text-foreground mb-3 flex items-center justify-between'>
                            <span className='truncate'>{c.title}</span>
                            <a
                                href={`/components/${c.slug}`}
                                target='_blank'
                                rel='noreferrer'
                                className='text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1'
                            >
                                Open
                                <Icons.ExternalLink size={12} />
                            </a>
                        </div>
                        <div className='overflow-hidden rounded-2xl border border-border bg-muted'>
                            <img src={`/api/components/${c.slug}/thumb`} alt={c.title} className='w-full h-[55vh] object-cover' />
                        </div>
                    </div>
                );
            }
            const code = componentDetail?.code || '';
            return (
                <div className='h-full w-full p-4 overflow-hidden flex flex-col'>
                    <div className='flex items-center justify-between mb-3'>
                        <div className='min-w-0'>
                            <div className='truncate text-sm font-semibold text-foreground'>{c.title}</div>
                            <div className='truncate text-[11px] text-muted-foreground'>{c.slug}</div>
                        </div>
                        <div className='flex items-center gap-2'>
                            {codeLoading ? <Icons.Loader2 size={16} className='animate-spin text-muted-foreground' /> : null}
                            <button
                                type='button'
                                onClick={async () => {
                                    try { await navigator.clipboard.writeText(code); } catch { /* ignore */ }
                                }}
                                disabled={!code}
                                className='px-3 py-2 text-xs rounded-xl bg-muted text-foreground hover:bg-muted/70 micro disabled:opacity-60 disabled:cursor-not-allowed'
                            >
                                <Icons.Copy size={14} className='inline-block mr-1 text-muted-foreground' />
                                Copy
                            </button>
                        </div>
                    </div>

                    <div className='flex-1 min-h-0'>
                        <CodeBlock
                            code={code || 'Select a component to load its code.'}
                            language='html'
                            wrapLongLines={false}
                        />
                    </div>
                </div>
            );
        }

        if (source === 'snippets') {
            const s = selected as CodeSnippet;
            return (
                <div className='h-full w-full p-4 overflow-hidden flex flex-col'>
                    <div className='flex items-center justify-between mb-3'>
                        <div className='min-w-0'>
                            <div className='truncate text-sm font-semibold text-foreground'>{s.title}</div>
                            <div className='truncate text-[11px] text-muted-foreground'>{s.page ? `${s.page} • ` : ''}{s.kind.toUpperCase()}</div>
                        </div>
                        <button
                            type='button'
                            onClick={async () => {
                                try { await navigator.clipboard.writeText(s.code); } catch { /* ignore */ }
                            }}
                            className='px-3 py-2 text-xs rounded-xl bg-muted text-foreground hover:bg-muted/70 micro'
                        >
                            <Icons.Copy size={14} className='inline-block mr-1 text-muted-foreground' />
                            Copy
                        </button>
                    </div>
                    <div className='flex-1 min-h-0'>
                        <CodeBlock
                            code={s.code}
                            language={toCodeLanguage(s.kind)}
                            wrapLongLines
                        />
                    </div>
                </div>
            );
        }

        const p = selected as Project;
        if (source === 'chats') {
            if (tab === 'preview') {
                if (!p.previewCode) {
                    return (
                        <div className='h-full w-full p-4 overflow-hidden flex flex-col items-center justify-center text-center'>
                            <div className='text-sm font-semibold text-foreground'>No preview available</div>
                            <div className='mt-1 text-[11px] text-muted-foreground'>Open the Code tab to view files.</div>
                        </div>
                    );
                }

                return (
                    <div className='h-full w-full p-3'>
                        <div className='h-[60vh] overflow-hidden rounded-2xl border border-border bg-black'>
                            <iframe
                                title={`Preview ${p.name}`}
                                srcDoc={p.previewCode}
                                className='h-full w-full'
                                sandbox='allow-scripts'
                            />
                        </div>
                    </div>
                );
            }

            if (tab === 'code') {
                const files = getChatFiles(p);
                const totalBytes = getChatTotalBytes(p);
                const fallbackName = (() => {
                    if (!files.length) return '';
                    const exact = files.find((f) => (f.name || '').toLowerCase() === 'index.html');
                    if (exact) return exact.name;
                    const firstHtml = files.find((f) => (f.name || '').toLowerCase().endsWith('.html'));
                    return (firstHtml || files[0]).name;
                })();

                const activeFileName = files.some((f) => f.name === chatCodeFileName)
                    ? chatCodeFileName
                    : fallbackName;
                const activeFile = files.find((f) => f.name === activeFileName) ?? null;
                const code = activeFile?.content || '';

                return (
                    <div className='h-full w-full p-4 overflow-hidden flex flex-col'>
                        <div className='flex items-center justify-between mb-3 gap-3'>
                            <div className='min-w-0'>
                                <div className='truncate text-sm font-semibold text-foreground'>Application code</div>
                                <div className='truncate text-[11px] text-muted-foreground'>
                                    {p.name} • {formatBytes(totalBytes)}
                                </div>
                            </div>
                            <div className='flex items-center gap-2'>
                                <select
                                    value={activeFileName}
                                    onChange={(e) => setChatCodeFileName(e.target.value)}
                                    className='h-9 max-w-[320px] rounded-xl border border-border bg-background px-3 text-xs text-foreground focus:outline-none'
                                    disabled={!files.length}
                                    aria-label='Select file'
                                >
                                    {files.length ? (
                                        files.map((f) => (
                                            <option key={f.name} value={f.name}>
                                                {f.name}
                                            </option>
                                        ))
                                    ) : (
                                        <option value=''>No files</option>
                                    )}
                                </select>
                                <button
                                    type='button'
                                    onClick={async () => {
                                        try { await navigator.clipboard.writeText(code); } catch { /* ignore */ }
                                    }}
                                    disabled={!code}
                                    className='px-3 py-2 text-xs rounded-xl bg-muted text-foreground hover:bg-muted/70 micro disabled:opacity-60 disabled:cursor-not-allowed'
                                    title='Copy'
                                >
                                    <Icons.Copy size={14} className='inline-block mr-1 text-muted-foreground' />
                                    Copy
                                </button>
                            </div>
                        </div>
                        <div className='flex-1 min-h-0'>
                            <CodeBlock
                                code={code || 'No code available.'}
                                language={toCodeLanguage(activeFile?.type)}
                                wrapLongLines={false}
                            />
                        </div>
                    </div>
                );
            }

            const messages = (p.messages || []).slice(-20);
            const transcript = messages
                .map((m) => {
                    const role = m.role === 'user' ? 'User' : m.role === 'assistant' ? 'Assistant' : 'System';
                    return `[${role}] ${m.content}`;
                })
                .join('\n\n');
            return (
                <div className='h-full w-full p-4 overflow-hidden flex flex-col'>
                    <div className='text-sm font-semibold text-foreground mb-2'>Transcript</div>
                    <div className='flex-1 min-h-0'>
                        <CodeBlock
                            code={transcript || 'No messages found.'}
                            language='text'
                            wrapLongLines
                        />
                    </div>
                </div>
            );
        }

        return null;
    })();

    const modal = (
        <div className='fixed inset-0 z-[240] flex items-center md:items-start justify-center p-4'>
            <div className='absolute inset-0 bg-black/45' onClick={onClose} />

            <div className='relative w-full max-w-5xl md:mt-10 glass-strong glass-border glass-shadow rounded-2xl overflow-hidden max-h-[calc(100vh-2rem)]'>
                <div className='flex items-center justify-between px-4 py-3 border-b border-border'>
                    <div className='flex items-center gap-2 min-w-0'>
                        {onBack ? (
                            <button
                                type='button'
                                onClick={onBack}
                                className='p-2 -ml-2 rounded-xl micro text-muted-foreground hover:text-foreground hover:bg-muted'
                                title='Back'
                            >
                                <Icons.ChevronLeft size={16} />
                            </button>
                        ) : null}

                        <span className='text-sm font-semibold text-foreground truncate'>{title}</span>
                        {itemsLoading ? <Icons.Loader2 size={14} className='animate-spin text-muted-foreground' /> : null}
                    </div>
                    <div className='flex items-center gap-2'>
                        {availableTabs.length > 1 ? (
                            <div className='flex items-center rounded-xl bg-muted border border-border overflow-hidden'>
                                {availableTabs.map((t) => (
                                    <button
                                        key={t}
                                        type='button'
                                        onClick={() => setTab(t)}
                                        className={`px-3 py-1.5 text-xs font-medium micro ${tab === t ? 'bg-background/60 text-foreground' : 'text-muted-foreground hover:text-foreground'}`}
                                    >
                                        {t === 'preview' ? 'Preview' : t === 'code' ? 'Code' : 'Chat'}
                                    </button>
                                ))}
                            </div>
                        ) : null}
                        <button
                            type='button'
                            onClick={handleInsert}
                            disabled={!selected || loading}
                            className='px-4 py-2 text-sm font-medium bg-primary text-primary-foreground rounded-xl hover:bg-primary/90 micro disabled:opacity-60 disabled:cursor-not-allowed'
                        >
                            {loading ? 'Inserting...' : 'Insert'}
                        </button>
                        <button
                            type='button'
                            onClick={onClose}
                            className='p-2 rounded-xl micro text-muted-foreground hover:text-foreground hover:bg-muted'
                            title='Close'
                        >
                            <Icons.X size={16} />
                        </button>
                    </div>
                </div>

                {error ? (
                    <div className='px-4 py-2 text-[11px] text-amber-400 border-b border-border'>{error}</div>
                ) : null}

                <div className='grid grid-cols-1 md:grid-cols-[360px_1fr] h-[min(70vh,calc(100vh-14rem))] overflow-hidden'>
                    <div className='border-b md:border-b-0 md:border-r border-border bg-card/30 flex flex-col h-full min-h-0'>
                        <div className='p-3'>
                            <div className='flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2'>
                                <Icons.Search size={14} className='text-muted-foreground' />
                                <input
                                    value={query}
                                    onChange={(e) => setQuery(e.target.value)}
                                    placeholder={placeholder}
                                    className='w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none'
                                />
                            </div>
                        </div>

                        <div className='px-2 pb-3 flex-1 overflow-auto custom-scrollbar'>
                            {leftList.length ? leftList : (
                                <div className='px-3 py-8 text-sm text-muted-foreground text-center'>
                                    No results.
                                </div>
                            )}
                        </div>
                    </div>

                    <div className='bg-background/20 h-full overflow-hidden min-h-0'>
                        {rightPane}
                    </div>
                </div>
            </div>
        </div>
    );

    if (typeof document === 'undefined') return modal;
    return createPortal(modal, document.body);
}
