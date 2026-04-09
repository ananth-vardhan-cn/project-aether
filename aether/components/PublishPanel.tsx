import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icons } from './ui/Icons';
import type { File as ProjectFile } from '../types';
import { isSupabaseConfigured } from '../lib/supabase';
import { getClientAuthSession } from '../lib/clientAuthSession';
import { inlineProjectAssetsForSrcDoc } from '../lib/previewPipeline';
import { TEMPLATE_CATEGORY_OPTIONS, normalizeTemplateCategory, type TemplateCategory } from '@/lib/marketplace-types';
import { fileNameToPageSlug, normalizeProjectFilePath, pageSlugToFileName } from '@/lib/page-path';
import { capturePostHogEvent } from '@/lib/posthog-client';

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
    deployedUrl?: string | null;
    deploymentStatus?: 'pending' | 'building' | 'live' | 'failed' | null;
    deploymentVersionNumber?: number | null;
};

type ProjectPageOption = {
    pageSlug: string;
    name: string;
};

type CoverCaptureJobStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';
type PublishPreviewImageSource = 'listing' | 'project_thumbnail' | 'manual';

type CoverCaptureJobResponse = {
    error?: string;
    coverUrl?: string | null;
    job?: {
        id?: string;
        status?: CoverCaptureJobStatus;
        errorMessage?: string | null;
    };
};

type MarketplaceAutofillResponse = {
    title?: string;
    description?: string;
    keywords?: string;
    category?: string;
    error?: string;
};

type PublishPanelProps = {
    isOpen: boolean;
    onClose: () => void;
    projectId: string;
    defaultName: string;
    defaultAuthor: string;
    defaultPageSlug: string;
    buildSummary?: string;
    latestPrompt?: string;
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
    const { accessToken } = await getClientAuthSession();
    return accessToken;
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
        name: normalizeProjectFilePath(file.name),
    }));
}

function pickEntryHtmlFile(files: ProjectFile[]) {
    const htmlFiles = files.filter((file) => file.type === 'html' || /\.(html?|htm)$/i.test(file.name));
    if (!htmlFiles.length) return null;

    const index = htmlFiles.find((file) => file.name.toLowerCase() === 'index.html' || file.name.toLowerCase() === 'index.htm');
    return index || htmlFiles.sort((a, b) => a.name.split('/').length - b.name.split('/').length)[0];
}

function pickHtmlFileForPage(files: ProjectFile[], pageSlug: string) {
    const normalizedPageSlug = slugify(pageSlug || 'home') || 'home';
    const preferredFileName = pageSlugToFileName(normalizedPageSlug);

    const exact = files.find((file) => file.name.toLowerCase() === preferredFileName.toLowerCase());
    if (exact) return exact;

    const bySlug = files.find((file) =>
        (file.type === 'html' || /\.(html?|htm)$/i.test(file.name))
        && fileNameToPageSlug(file.name) === normalizedPageSlug
    );
    if (bySlug) return bySlug;

    return pickEntryHtmlFile(files);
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

function buildPublishHtmlPayload(files: ProjectFile[], title: string, pageSlug: string) {
    const normalizedFiles = normalizeProjectFiles(files);
    const entry = pickHtmlFileForPage(normalizedFiles, pageSlug);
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
    buildSummary,
    latestPrompt,
    projectPages,
    files,
    canPublish,
}: PublishPanelProps) {
    const [activeTab, setActiveTab] = useState<PublishTab>('general');
    const [publishSlug, setPublishSlug] = useState(slugify(defaultName) || 'my-project');
    const [pageSlug, setPageSlug] = useState(defaultPageSlug || 'home');
    const [title, setTitle] = useState(defaultName);
    const [category, setCategory] = useState<TemplateCategory>('other');
    const [author, setAuthor] = useState(defaultAuthor);
    const [seoByPage, setSeoByPage] = useState<Record<string, SeoEntry>>({});
    const [isPrivate, setIsPrivate] = useState(false);
    const [includeWatermark, setIncludeWatermark] = useState(true);
    const [shareSourceCode, setShareSourceCode] = useState(true);
    const [canUsePrivate, setCanUsePrivate] = useState(false);
    const [cover, setCover] = useState<File | null>(null);
    const [existingCoverUrl, setExistingCoverUrl] = useState<string | null>(null);
    const [, setExistingCoverSource] = useState<PublishPreviewImageSource | null>(null);
    const [shouldPublishGeneratedCover, setShouldPublishGeneratedCover] = useState(false);
    const [faviconFile, setFaviconFile] = useState<File | null>(null);
    const [slugCheckState, setSlugCheckState] = useState<'idle' | 'checking' | 'available' | 'taken' | 'error'>('idle');
    const [slugCheckMessage, setSlugCheckMessage] = useState('');
    const [isLoadingSettings, setIsLoadingSettings] = useState(false);
    const [isPublishing, setIsPublishing] = useState(false);
    const [isGeneratingCover, setIsGeneratingCover] = useState(false);
    const [isAutoFillingMetadata, setIsAutoFillingMetadata] = useState(false);
    const [coverGenerationError, setCoverGenerationError] = useState<string | null>(null);
    const [metadataAutoFillError, setMetadataAutoFillError] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<PublishResult | null>(null);
    const [deploymentStatus, setDeploymentStatus] = useState<PublishResult['deploymentStatus'] | null>(null);
    const [deploymentVersionNumber, setDeploymentVersionNumber] = useState<number | null>(null);
    const [existingDeployedUrl, setExistingDeployedUrl] = useState<string | null>(null);

    const panelRef = useRef<HTMLDivElement>(null);
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const wasOpenRef = useRef(false);
    const wasPublishingRef = useRef(false);
    const coverPollTimeoutRef = useRef<number | null>(null);
    const coverRequestKeyRef = useRef('');
    const metadataRequestKeyRef = useRef('');
    const titleTouchedRef = useRef(false);
    const slugTouchedRef = useRef(false);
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

    const stopCoverPolling = useCallback(() => {
        if (coverPollTimeoutRef.current != null) {
            window.clearTimeout(coverPollTimeoutRef.current);
            coverPollTimeoutRef.current = null;
        }
    }, []);

    const loadPublishSettings = useCallback(async () => {
        const accessToken = await getFreshAccessToken();
        if (!accessToken) return null;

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
                category?: string;
                pageSlug?: string;
                seoByPage?: Record<string, SeoEntry>;
                isPrivate?: boolean;
                includeWatermark?: boolean;
                shareSourceCode?: boolean;
                canUsePrivate?: boolean;
                deploymentStatus?: PublishResult['deploymentStatus'];
                deploymentVersionNumber?: number | null;
                deployedUrl?: string | null;
                previewImageUrl?: string | null;
                previewImageSource?: Exclude<PublishPreviewImageSource, 'manual'>;
            };
        };
        if (!response.ok || !payload?.settings) return null;
        return payload.settings;
    }, [defaultName, defaultPageSlug, projectId]);

    useEffect(() => {
        if (!isOpen) {
            wasOpenRef.current = false;
            coverRequestKeyRef.current = '';
            stopCoverPolling();
            return;
        }
        if (wasOpenRef.current) return;
        wasOpenRef.current = true;
        const normalizedDefaultPage = pageOptions.find((entry) => entry.pageSlug === slugify(defaultPageSlug || ''))?.pageSlug || pageOptions[0]?.pageSlug || 'home';
        setPublishSlug(slugify(defaultName) || 'my-project');
        setPageSlug(normalizedDefaultPage);
        setTitle(defaultName);
        setCategory('other');
        setAuthor(defaultAuthor);
        setSeoByPage({ [normalizedDefaultPage]: { title: '', keywords: '', description: '' } });
        setIsPrivate(false);
        setIncludeWatermark(true);
        setShareSourceCode(true);
        setCanUsePrivate(false);
        setCover(null);
        setExistingCoverUrl(null);
        setExistingCoverSource(null);
        setShouldPublishGeneratedCover(false);
        setFaviconFile(null);
        setSlugCheckState('idle');
        setSlugCheckMessage('');
        setIsLoadingSettings(false);
        setIsPublishing(false);
        setIsGeneratingCover(false);
        setIsAutoFillingMetadata(false);
        setCoverGenerationError(null);
        setMetadataAutoFillError(null);
        setError(null);
        setResult(null);
        setDeploymentStatus(null);
        setDeploymentVersionNumber(null);
        setExistingDeployedUrl(null);
        titleTouchedRef.current = false;
        slugTouchedRef.current = false;
        setTimeout(() => panelRef.current?.focus(), 0);
    }, [defaultAuthor, defaultName, defaultPageSlug, isOpen, pageOptions, stopCoverPolling]);

    useEffect(() => {
        if (!isOpen || !projectId) return;
        let active = true;
        const run = async () => {
            setIsLoadingSettings(true);
            try {
                const settings = await loadPublishSettings();
                if (!settings || !active) return;
                const normalizedPage = slugify(settings.pageSlug || '') || pageOptions[0]?.pageSlug || 'home';
                setPublishSlug(slugify(settings.publishSlug || '') || slugify(defaultName) || 'my-project');
                setTitle(String(settings.title || defaultName));
                setCategory(normalizeTemplateCategory(settings.category));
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
                setExistingCoverSource(settings.previewImageSource || null);
                setExistingDeployedUrl(settings.deployedUrl || null);
                setDeploymentStatus(settings.deploymentStatus || null);
                setDeploymentVersionNumber(
                    typeof settings.deploymentVersionNumber === 'number'
                        ? settings.deploymentVersionNumber
                        : null
                );
                setShouldPublishGeneratedCover(false);
                titleTouchedRef.current = Boolean(String(settings.title || '').trim() && String(settings.title || '').trim() !== defaultName);
                slugTouchedRef.current = Boolean(
                    String(settings.publishSlug || '').trim()
                    && slugify(settings.publishSlug || '') !== slugify(settings.title || defaultName)
                );
            } finally {
                if (active) setIsLoadingSettings(false);
            }
        };
        void run();
        return () => {
            active = false;
        };
    }, [defaultName, isOpen, loadPublishSettings, pageOptions, projectId]);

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
            stopCoverPolling();
        };
    }, [stopCoverPolling]);

    useEffect(() => {
        return () => {
            if (coverObjectUrl) URL.revokeObjectURL(coverObjectUrl);
        };
    }, [coverObjectUrl]);

    useEffect(() => {
        if (isPublishing) {
            wasPublishingRef.current = true;
            return;
        }
        if (!wasPublishingRef.current) return;
        wasPublishingRef.current = false;

        if (!error && !result && deploymentStatus !== 'failed' && deploymentStatus !== 'live') {
            return;
        }

        const container = scrollContainerRef.current;
        if (!container) return;

        window.requestAnimationFrame(() => {
            container.scrollTo({ top: 0, behavior: 'smooth' });
        });
    }, [deploymentStatus, error, isPublishing, result]);

    const pollCoverJob = useCallback(async (accessToken: string, requestKey: string, jobId: string, pageSlugForJob: string) => {
        try {
            const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/cover/job?jobId=${encodeURIComponent(jobId)}&page=${encodeURIComponent(pageSlugForJob)}`, {
                headers: { Authorization: `Bearer ${accessToken}` },
                cache: 'no-store',
            });
            const payload = (await response.json().catch(() => null)) as CoverCaptureJobResponse | null;
            if (coverRequestKeyRef.current !== requestKey) return;
            if (!response.ok) {
                throw new Error(payload?.error || 'Failed to load preview image.');
            }

            const status = payload?.job?.status || 'pending';
            if (status === 'completed') {
                setIsGeneratingCover(false);
                setCoverGenerationError(null);
                if (payload?.coverUrl) {
                    setExistingCoverUrl(payload.coverUrl);
                    setExistingCoverSource('project_thumbnail');
                    setShouldPublishGeneratedCover(true);
                } else {
                    const settings = await loadPublishSettings();
                    if (coverRequestKeyRef.current !== requestKey) return;
                    setExistingCoverUrl(settings?.previewImageUrl || null);
                    setExistingCoverSource(settings?.previewImageSource || null);
                    setShouldPublishGeneratedCover(settings?.previewImageSource === 'project_thumbnail');
                }
                return;
            }

            if (status === 'failed' || status === 'cancelled') {
                setIsGeneratingCover(false);
                setCoverGenerationError(payload?.job?.errorMessage || 'Automatic preview generation failed.');
                return;
            }

            setIsGeneratingCover(true);
            setCoverGenerationError(null);
            stopCoverPolling();
            coverPollTimeoutRef.current = window.setTimeout(() => {
                void pollCoverJob(accessToken, requestKey, jobId, pageSlugForJob);
            }, 1800);
        } catch (err: unknown) {
            if (coverRequestKeyRef.current !== requestKey) return;
            setIsGeneratingCover(false);
            setCoverGenerationError(err instanceof Error ? err.message : 'Automatic preview generation failed.');
        }
    }, [loadPublishSettings, projectId, stopCoverPolling]);

    const requestAutomaticCover = useCallback(async (
        pageSlugForJob: string,
        options?: { forceRefresh?: boolean },
    ) => {
        if (!isOpen || !projectId || cover) return;

        const accessToken = await getFreshAccessToken();
        if (!accessToken) return;

        const requestKey = `${projectId}:${pageSlugForJob}:${Date.now()}`;
        coverRequestKeyRef.current = requestKey;
        setIsGeneratingCover(true);
        setCoverGenerationError(null);
        setShouldPublishGeneratedCover(false);
        stopCoverPolling();

        try {
            const { publishHtml } = buildPublishHtmlPayload(files, title || defaultName, pageSlugForJob);
            const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/cover/job`, {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    pageSlug: pageSlugForJob,
                    inlineHtml: publishHtml,
                    title: title || defaultName,
                    forceRefresh: Boolean(options?.forceRefresh),
                }),
            });
            const payload = (await response.json().catch(() => null)) as CoverCaptureJobResponse | null;
            if (coverRequestKeyRef.current !== requestKey) return;
            if (!response.ok) {
                throw new Error(payload?.error || 'Failed to generate preview image.');
            }

            if (payload?.coverUrl) {
                setExistingCoverUrl(payload.coverUrl);
                setExistingCoverSource('project_thumbnail');
                setShouldPublishGeneratedCover(true);
            }
            const status = payload?.job?.status || 'pending';
            if (status === 'completed') {
                setIsGeneratingCover(false);
                setCoverGenerationError(null);
                return;
            }

            const jobId = String(payload?.job?.id || '').trim();
            if (!jobId) {
                throw new Error('Preview job started but no job id was returned.');
            }
            await pollCoverJob(accessToken, requestKey, jobId, pageSlugForJob);
        } catch (err: unknown) {
            if (coverRequestKeyRef.current !== requestKey) return;
            setIsGeneratingCover(false);
            setCoverGenerationError(err instanceof Error ? err.message : 'Failed to generate preview image.');
        }
    }, [cover, defaultName, files, isOpen, pollCoverJob, projectId, stopCoverPolling, title]);

    useEffect(() => {
        if (!isOpen || !projectId || !pageSlug) return;
        void requestAutomaticCover(pageSlug);
    }, [isOpen, pageSlug, projectId, requestAutomaticCover]);

    const checkSlugAvailability = useCallback(async (slugValue?: string) => {
        setSlugCheckState('checking');
        setSlugCheckMessage('');
        try {
            const normalized = slugify(slugValue ?? publishSlug);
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
    }, [projectId, publishSlug]);

    const autoFillMetadata = useCallback(async (
        pageSlugForMetadata: string,
        options?: { forceRefresh?: boolean },
    ) => {
        if (!isOpen || !projectId) return;

        const accessToken = await getFreshAccessToken();
        if (!accessToken) return;

        const normalizedPageSlug = slugify(pageSlugForMetadata || 'home') || 'home';
        const currentEntry = seoByPage[normalizedPageSlug] || { title: '', keywords: '', description: '' };
        const shouldSkip = !options?.forceRefresh
            && titleTouchedRef.current
            && Boolean(currentEntry.title.trim() && currentEntry.keywords.trim() && currentEntry.description.trim());
        if (shouldSkip) return;

        const requestKey = `${projectId}:${normalizedPageSlug}:${Date.now()}`;
        metadataRequestKeyRef.current = requestKey;
        setIsAutoFillingMetadata(true);
        setMetadataAutoFillError(null);

        try {
            const { publishHtml } = buildPublishHtmlPayload(files, title || defaultName, normalizedPageSlug);
            const response = await fetch('/api/marketplace/autofill', {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    html: publishHtml,
                    pageSlug: normalizedPageSlug,
                    projectName: defaultName,
                    buildSummary,
                    latestPrompt,
                }),
            });
            const payload = (await response.json().catch(() => null)) as MarketplaceAutofillResponse | null;
            if (metadataRequestKeyRef.current !== requestKey) return;
            if (!response.ok) {
                throw new Error(payload?.error || 'Failed to auto-fill metadata.');
            }

            const suggestedTitle = String(payload?.title || '').trim();
            const suggestedDescription = String(payload?.description || '').trim();
            const suggestedKeywords = String(payload?.keywords || '').trim();
            const suggestedCategory = normalizeTemplateCategory(payload?.category);
            const currentTitleSlug = slugify(String(title || defaultName));

            setSeoByPage((prev) => {
                const previous = prev[normalizedPageSlug] || { title: '', keywords: '', description: '' };
                return {
                    ...prev,
                    [normalizedPageSlug]: {
                        ...previous,
                        title: options?.forceRefresh || !previous.title.trim() ? suggestedTitle : previous.title,
                        keywords: options?.forceRefresh || !previous.keywords.trim() ? suggestedKeywords : previous.keywords,
                        description: options?.forceRefresh || !previous.description.trim() ? suggestedDescription : previous.description,
                    },
                };
            });

            if (
                suggestedTitle
                && (options?.forceRefresh
                    || !titleTouchedRef.current
                    || !String(title || '').trim()
                    || String(title || '').trim() === defaultName)
            ) {
                setTitle(suggestedTitle);
            }
            if (
                suggestedTitle
                && (options?.forceRefresh
                    || !slugTouchedRef.current
                    || !String(publishSlug || '').trim()
                    || slugify(publishSlug) === currentTitleSlug)
            ) {
                const suggestedSlug = slugify(suggestedTitle);
                if (suggestedSlug) {
                    slugTouchedRef.current = false;
                    setPublishSlug(suggestedSlug);
                    void checkSlugAvailability(suggestedSlug);
                }
            }
            if (options?.forceRefresh || category === 'other') {
                setCategory(suggestedCategory);
            }
        } catch (err: unknown) {
            if (metadataRequestKeyRef.current !== requestKey) return;
            setMetadataAutoFillError(err instanceof Error ? err.message : 'Failed to auto-fill metadata.');
        } finally {
            if (metadataRequestKeyRef.current === requestKey) {
                setIsAutoFillingMetadata(false);
            }
        }
    }, [buildSummary, category, checkSlugAvailability, defaultName, files, isOpen, latestPrompt, projectId, publishSlug, seoByPage, title]);

    useEffect(() => {
        if (!isOpen || !pageSlug) return;
        const currentEntry = seoByPage[pageSlug] || { title: '', keywords: '', description: '' };
        const needsSeo = !currentEntry.title.trim() || !currentEntry.keywords.trim() || !currentEntry.description.trim();
        const needsTitle = !String(title || '').trim() || String(title || '').trim() === defaultName;
        if (!needsSeo && !needsTitle) return;
        void autoFillMetadata(pageSlug);
    }, [autoFillMetadata, defaultName, isOpen, pageSlug, seoByPage, title]);

    const currentSeo = seoByPage[pageSlug] || { title: '', keywords: '', description: '' };
    const previewUrl = coverObjectUrl || existingCoverUrl;
    const canSubmit = canPublish && Boolean(files?.length) && Boolean(previewUrl) && !isPublishing;
    const marketplaceUrl = result ? `/marketplace/${result.slug}` : null;
    const deployedUrl = result?.deployedUrl || existingDeployedUrl;

    const updateCurrentSeo = (updates: Partial<SeoEntry>) => {
        setSeoByPage((prev) => ({
            ...prev,
            [pageSlug]: {
                ...(prev[pageSlug] || { title: '', keywords: '', description: '' }),
                ...updates,
            },
        }));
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

        const normalizedPublishSlug = slugify(publishSlug);
        const publishAccessMode = canUsePrivate ? (isPrivate ? 'private' : 'public') : 'public';
        const sourceCodeMode = canUsePrivate ? shareSourceCode : true;

        setIsPublishing(true);
        capturePostHogEvent('publish_started', {
            source: 'studio',
            project_id: projectId,
            page_slug: pageSlug,
            publish_slug: normalizedPublishSlug,
            category,
            access_mode: publishAccessMode,
            share_source_code: sourceCodeMode,
        });
        try {
            const { publishHtml, htmlFileName } = buildPublishHtmlPayload(files, title, pageSlug);
            const htmlFile = new File([publishHtml], htmlFileName, { type: 'text/html' });
            const formData = new FormData();
            formData.append('publish_source', 'studio');
            formData.append('project_id', projectId);
            formData.append('file', htmlFile);
            formData.append('title', title.trim());
            formData.append('category', category);
            formData.append('author', author.trim());
            formData.append('publish_slug', normalizedPublishSlug);
            formData.append('page_slug', pageSlug);
            formData.append('seo_by_page', JSON.stringify(seoByPage));
            formData.append('is_private', String(publishAccessMode === 'private'));
            formData.append('include_watermark', String(includeWatermark));
            formData.append('share_source_code', String(sourceCodeMode));
            if (!cover && shouldPublishGeneratedCover) {
                formData.append('cover_source', 'project_thumbnail');
            }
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
            const payload = (await response.json().catch(() => null)) as null | {
                error?: string;
                item?: { slug?: string };
                site?: {
                    deployedUrl?: string;
                    deploymentStatus?: PublishResult['deploymentStatus'];
                    deploymentVersionNumber?: number;
                };
            };
            if (!response.ok) throw new Error(payload?.error || 'Failed to publish.');

            const slug = String(payload?.item?.slug || '').trim();
            if (!slug) throw new Error('Publish succeeded but no listing slug was returned.');
            const nextDeployedUrl = String(payload?.site?.deployedUrl || '').trim() || null;
            const nextDeploymentStatus = payload?.site?.deploymentStatus || null;
            const nextVersionNumber = payload?.site?.deploymentVersionNumber ?? null;
            setResult({
                slug,
                deployedUrl: nextDeployedUrl,
                deploymentStatus: nextDeploymentStatus,
                deploymentVersionNumber: nextVersionNumber,
            });
            setExistingDeployedUrl(nextDeployedUrl);
            setDeploymentStatus(nextDeploymentStatus);
            setDeploymentVersionNumber(
                typeof nextVersionNumber === 'number' && Number.isFinite(nextVersionNumber)
                    ? nextVersionNumber
                    : null
            );
            setSlugCheckState('available');
            setSlugCheckMessage('Available');
            capturePostHogEvent('publish_succeeded', {
                source: 'studio',
                project_id: projectId,
                page_slug: pageSlug,
                publish_slug: normalizedPublishSlug,
                listing_slug: slug,
                category,
                access_mode: publishAccessMode,
                share_source_code: sourceCodeMode,
                deployment_version: nextVersionNumber,
            });
            window.dispatchEvent(new CustomEvent('marketplace:templatesUpdated'));
            window.dispatchEvent(new CustomEvent('aether:projects:refresh'));
        } catch (err: unknown) {
            const errorMessage = err instanceof Error ? err.message : 'Failed to publish.';
            capturePostHogEvent('publish_failed', {
                source: 'studio',
                project_id: projectId,
                page_slug: pageSlug,
                publish_slug: normalizedPublishSlug,
                category,
                access_mode: publishAccessMode,
                share_source_code: sourceCodeMode,
                error_message: errorMessage,
            });
            setError(errorMessage);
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
                            <p className="text-xs text-muted-foreground mt-1">This will publish your website and make it shareable via a public template listing.</p>
                        </div>
                        <button onClick={onClose} className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted/80 rounded-full" title="Close">
                            <Icons.X size={16} />
                        </button>
                    </div>
                    <div className="space-y-2">
                        <div className="flex items-center gap-2">
                            <input value={publishSlug} onChange={(e) => { slugTouchedRef.current = true; setPublishSlug(e.target.value); setSlugCheckState('idle'); setSlugCheckMessage(''); }} className="flex-1 rounded-lg border border-border bg-background px-3 py-2 text-sm" placeholder="my-project" />
                            <button type="button" onClick={() => void checkSlugAvailability()} disabled={slugCheckState === 'checking'} className="rounded-lg border border-border bg-background px-3 py-2 text-xs font-medium hover:bg-muted/80 disabled:opacity-50">
                                {slugCheckState === 'checking' ? 'Checking...' : 'Check'}
                            </button>
                            <span className="text-xs text-muted-foreground">.foryn.app</span>
                        </div>
                        {slugCheckMessage ? <p className={`text-xs ${slugCheckState === 'available' ? 'text-emerald-400' : slugCheckState === 'taken' ? 'text-amber-400' : 'text-red-300'}`}>{slugCheckMessage}</p> : null}
                    </div>
                    <div className="flex items-center gap-2 text-sm">
                        <button type="button" onClick={() => setActiveTab('general')} className={`px-2 py-1 border-b-2 ${activeTab === 'general' ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>General</button>
                        <button type="button" onClick={() => setActiveTab('seo')} className={`px-2 py-1 border-b-2 ${activeTab === 'seo' ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>SEO</button>
                    </div>
                </div>

                <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-4 space-y-4">
                    {isLoadingSettings ? <div className="rounded-xl border border-border bg-card px-3 py-2 text-xs text-muted-foreground">Loading publish settings...</div> : null}
                    {result && marketplaceUrl ? <a href={marketplaceUrl} className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 block text-xs text-emerald-200 hover:underline">Published. Open listing.</a> : null}
                    {deployedUrl ? (
                        <a
                            href={deployedUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 block text-xs text-emerald-200 hover:underline"
                        >
                            Live site ready. Open deployed website.
                        </a>
                    ) : null}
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
                                <div className="mb-2 flex items-center justify-between gap-2">
                                    <label className="block text-xs font-semibold text-muted-foreground">Title</label>
                                    <button
                                        type="button"
                                        onClick={() => void autoFillMetadata(pageSlug, { forceRefresh: true })}
                                        disabled={isAutoFillingMetadata || isPublishing}
                                        className="text-[11px] font-medium text-muted-foreground transition hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        {isAutoFillingMetadata ? 'Generating...' : 'Auto generate'}
                                    </button>
                                </div>
                                <input value={title} onChange={(e) => { titleTouchedRef.current = true; setTitle(e.target.value); }} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" />
                            </div>
                            <div>
                                <label className="mb-2 block text-xs font-semibold text-muted-foreground">Category</label>
                                <select value={category} onChange={(e) => setCategory(normalizeTemplateCategory(e.target.value))} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm">
                                    {TEMPLATE_CATEGORY_OPTIONS.map((option) => (
                                        <option key={option.value} value={option.value}>{option.label}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <div className="mb-2 flex items-center justify-between gap-2">
                                    <label className="block text-xs font-semibold text-muted-foreground">Preview Image (Required)</label>
                                    {!cover ? (
                                        <button
                                            type="button"
                                            onClick={() => void requestAutomaticCover(pageSlug, { forceRefresh: true })}
                                            disabled={isGeneratingCover || isPublishing}
                                            className="text-[11px] font-medium text-muted-foreground transition hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                            {isGeneratingCover ? 'Refreshing...' : 'Regenerate preview'}
                                        </button>
                                    ) : null}
                                </div>
                                <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={(e) => { const file = e.target.files?.[0] ?? null; stopCoverPolling(); coverRequestKeyRef.current = ''; setCover(file); setCoverGenerationError(null); setIsGeneratingCover(false); if (file) { setExistingCoverUrl(null); setExistingCoverSource('manual'); setShouldPublishGeneratedCover(false); } e.target.value = ''; }} className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs" />
                                {isGeneratingCover ? <p className="mt-2 text-xs text-emerald-300">Generating a preview image automatically...</p> : null}
                                {coverGenerationError ? <p className="mt-2 text-xs text-amber-300">{coverGenerationError}</p> : null}
                                {metadataAutoFillError && activeTab === 'general' ? <p className="mt-2 text-xs text-amber-300">{metadataAutoFillError}</p> : null}
                                {previewUrl ? <img src={previewUrl} alt="Preview" className="mt-2 w-full rounded-lg border border-border" /> : null}
                            </div>
                            <div className="rounded-xl border border-border bg-card p-3 space-y-2">
                                <div className="flex items-center justify-between gap-3">
                                    <span className="text-xs font-semibold text-muted-foreground">Deployment Status</span>
                                    <span className={`rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ${
                                        deploymentStatus === 'live'
                                            ? 'bg-emerald-500/15 text-emerald-300'
                                            : deploymentStatus === 'failed'
                                                ? 'bg-red-500/15 text-red-300'
                                                : deploymentStatus === 'building' || deploymentStatus === 'pending'
                                                    ? 'bg-amber-500/15 text-amber-200'
                                                    : 'bg-muted text-muted-foreground'
                                    }`}>
                                        {deploymentStatus || 'not deployed'}
                                    </span>
                                </div>
                                <div className="text-xs text-muted-foreground">
                                    {deploymentVersionNumber ? `Current deployment version: v${deploymentVersionNumber}` : 'No live deployment yet.'}
                                </div>
                                {deployedUrl ? (
                                    <a href={deployedUrl} target="_blank" rel="noreferrer" className="text-xs text-blue-300 hover:text-blue-200 hover:underline">
                                        View deployed site
                                    </a>
                                ) : null}
                            </div>
                        </>
                    ) : null}

                    {activeTab === 'seo' ? (
                        <>
                            <div>
                                <div className="mb-2 flex items-center justify-between gap-2">
                                    <label className="block text-xs font-semibold text-muted-foreground">Title</label>
                                    <button
                                        type="button"
                                        onClick={() => void autoFillMetadata(pageSlug, { forceRefresh: true })}
                                        disabled={isAutoFillingMetadata || isPublishing}
                                        className="text-[11px] font-medium text-muted-foreground transition hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                        {isAutoFillingMetadata ? 'Generating...' : 'Auto generate'}
                                    </button>
                                </div>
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
                            {isAutoFillingMetadata ? <p className="text-xs text-emerald-300">Generating SEO metadata automatically...</p> : null}
                            {metadataAutoFillError ? <p className="text-xs text-amber-300">{metadataAutoFillError}</p> : null}
                        </>
                    ) : null}

                    <div className="rounded-xl border border-border bg-card p-3 space-y-2">
                        <label className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={isPrivate} disabled={!canUsePrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
                            <span className={!canUsePrivate ? 'text-muted-foreground' : 'text-foreground'}>Make this private {!canUsePrivate ? '(PRO)' : ''}</span>
                        </label>
                        <label className="flex items-center gap-2 text-sm">
                            <input type="checkbox" checked={includeWatermark} onChange={(e) => setIncludeWatermark(e.target.checked)} />
                            <span>Include Foryn watermark</span>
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
