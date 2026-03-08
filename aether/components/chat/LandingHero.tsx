import React, { useMemo, useState, useEffect } from 'react';
import { ViewState, AI_MODELS, type ChatAttachment } from '../../types';
import { Icons } from '../ui/Icons';
import { sanitizePrompt, getPromptLimits } from '../../lib/sanitize';
import { motion } from 'framer-motion';
import { ChatInputBox } from './ChatInputBox';
import { SiteFooter } from '@/components/site-footer';
import type { MarketplaceTemplate } from '@/lib/marketplace-types';
import type { ChatInterfaceProps } from './chatInterfaceTypes';
import { CoverMedia } from '@/components/ui/cover-media';
import { EngagementMetrics } from '@/components/ui/engagement-metrics';

const LIMITS = getPromptLimits();
const MAX_INPUT_CHARS = LIMITS.maxInputLength;
const MAX_CONTEXT_CHARS = LIMITS.maxContextLength;
const LANDING_TEMPLATES_CACHE_KEY = 'aether:landing:templates:v1';
const LANDING_TEMPLATES_CACHE_TTL_MS = 2 * 60 * 1000;

const PLACEHOLDER_PROMPTS = [
    "Build a SaaS landing page for an AI startup...",
    "Create a crypto trading dashboard with dark mode...",
    "Design a portfolio website for a creative agency..."
];

type LandingTemplatesCachePayload = {
    updatedAt: number;
    trending: MarketplaceTemplate[];
    latest: MarketplaceTemplate[];
};

function readLandingTemplatesCache(): LandingTemplatesCachePayload | null {
    if (typeof window === 'undefined') return null;
    try {
        const raw = window.sessionStorage.getItem(LANDING_TEMPLATES_CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<LandingTemplatesCachePayload>;
        const updatedAt = Number(parsed.updatedAt);
        if (!Number.isFinite(updatedAt)) return null;
        if (Date.now() - updatedAt > LANDING_TEMPLATES_CACHE_TTL_MS) return null;
        if (!Array.isArray(parsed.trending) || !Array.isArray(parsed.latest)) return null;
        return {
            updatedAt,
            trending: parsed.trending,
            latest: parsed.latest,
        };
    } catch {
        return null;
    }
}

function writeLandingTemplatesCache(payload: LandingTemplatesCachePayload) {
    if (typeof window === 'undefined') return;
    try {
        window.sessionStorage.setItem(LANDING_TEMPLATES_CACHE_KEY, JSON.stringify(payload));
    } catch {
        // Ignore cache write failures.
    }
}

export const LandingHero: React.FC<ChatInterfaceProps> = (props) => {
    const {
        onSendMessage,
        viewState,
        isLoading,
        projects = [],
        onSelectProject,
        onPinProject,
        currentFiles = [],
        selectedModel = AI_MODELS[0],
        onSelectModel,
        configuredProviders = { gemini: true, anthropic: false, openai: false },
        onApiKeysClick,
        inputPlaceholder,
    } = props;
    const [input, setInput] = useState('');
    const [placeholderIndex, setPlaceholderIndex] = useState(0);
    const [showAllLandingProjects, setShowAllLandingProjects] = useState(false);
    const [templatesLoading, setTemplatesLoading] = useState(false);
    const [templatesError, setTemplatesError] = useState<string | null>(null);
    const [trendingTemplates, setTrendingTemplates] = useState<MarketplaceTemplate[]>([]);
    const [latestTemplates, setLatestTemplates] = useState<MarketplaceTemplate[]>([]);
    const [showAllTrendingTemplates, setShowAllTrendingTemplates] = useState(false);
    const [showAllFreeTemplates, setShowAllFreeTemplates] = useState(false);
    const [showAllProTemplates, setShowAllProTemplates] = useState(false);
    const landingProjects = useMemo(() => {
        return [...projects]
            .filter((project) => project.files.length > 0 || project.previewCode)
            .sort((left, right) => {
                const leftTime = new Date(left.lastModified).getTime();
                const rightTime = new Date(right.lastModified).getTime();
                return rightTime - leftTime;
            });
    }, [projects]);
    const canExpandLandingProjects = landingProjects.length > 3;
    const visibleLandingProjects = useMemo(
        () => (showAllLandingProjects ? landingProjects : landingProjects.slice(0, 3)),
        [landingProjects, showAllLandingProjects]
    );
    const freeTemplates = useMemo(
        () => latestTemplates.filter((template) => !template.premium),
        [latestTemplates]
    );
    const proTemplates = useMemo(
        () => latestTemplates.filter((template) => Boolean(template.premium)),
        [latestTemplates]
    );
    const visibleTrendingTemplates = useMemo(
        () => (showAllTrendingTemplates ? trendingTemplates : trendingTemplates.slice(0, 3)),
        [showAllTrendingTemplates, trendingTemplates]
    );
    const visibleFreeTemplates = useMemo(
        () => (showAllFreeTemplates ? freeTemplates : freeTemplates.slice(0, 3)),
        [freeTemplates, showAllFreeTemplates]
    );
    const visibleProTemplates = useMemo(
        () => (showAllProTemplates ? proTemplates : proTemplates.slice(0, 3)),
        [proTemplates, showAllProTemplates]
    );
    const canExpandTrendingTemplates = trendingTemplates.length > 3;
    const canExpandFreeTemplates = freeTemplates.length > 3;
    const canExpandProTemplates = proTemplates.length > 3;

    useEffect(() => {
        if (landingProjects.length <= 3) setShowAllLandingProjects(false);
    }, [landingProjects.length]);

    useEffect(() => {
        if (trendingTemplates.length <= 3) setShowAllTrendingTemplates(false);
    }, [trendingTemplates.length]);

    useEffect(() => {
        if (freeTemplates.length <= 3) setShowAllFreeTemplates(false);
    }, [freeTemplates.length]);

    useEffect(() => {
        if (proTemplates.length <= 3) setShowAllProTemplates(false);
    }, [proTemplates.length]);

    useEffect(() => {
        if (viewState !== ViewState.LANDING) return;
        const controller = new AbortController();
        const cache = readLandingTemplatesCache();
        const hasCachedTemplates = Boolean(cache);
        if (cache) {
            setTrendingTemplates(Array.isArray(cache.trending) ? cache.trending : []);
            setLatestTemplates(Array.isArray(cache.latest) ? cache.latest : []);
        }

        const fetchTemplates = async () => {
            setTemplatesLoading(!hasCachedTemplates);
            setTemplatesError(null);
            try {
                const [trendingResponse, latestResponse] = await Promise.all([
                    fetch('/api/marketplace?sort=views&time=trending&limit=30', { signal: controller.signal }),
                    fetch('/api/marketplace?sort=latest&limit=100', { signal: controller.signal }),
                ]);
                if (!trendingResponse.ok) throw new Error('Failed to load trending templates.');
                if (!latestResponse.ok) throw new Error('Failed to load templates.');

                const trendingData = await trendingResponse.json() as { items?: MarketplaceTemplate[] };
                const latestData = await latestResponse.json() as { items?: MarketplaceTemplate[] };
                const latestItems = Array.isArray(latestData.items) ? latestData.items : [];
                const trendingItems = Array.isArray(trendingData.items) ? trendingData.items : [];
                const fallbackTrending = [...latestItems].sort(
                    (left, right) => (Number(right.viewsCount || 0) - Number(left.viewsCount || 0))
                );
                const resolvedTrending = trendingItems.length > 0 ? trendingItems : fallbackTrending.slice(0, 30);
                setTrendingTemplates(resolvedTrending);
                setLatestTemplates(latestItems);
                writeLandingTemplatesCache({
                    updatedAt: Date.now(),
                    trending: resolvedTrending,
                    latest: latestItems,
                });
            } catch (error: unknown) {
                if (controller.signal.aborted) return;
                if (!hasCachedTemplates) {
                    setTemplatesError(error instanceof Error ? error.message : 'Failed to load templates.');
                }
            } finally {
                if (!controller.signal.aborted) setTemplatesLoading(false);
            }
        };

        void fetchTemplates();
        return () => controller.abort();
    }, [viewState]);

    const openTemplate = (slug: string) => {
        window.location.href = `/marketplace/${encodeURIComponent(slug)}`;
    };

    const resolveTemplateCoverSrc = (template: MarketplaceTemplate) => {
        const cover = String(template.coverImage || '').trim();
        if (!cover) return null;
        if (cover.startsWith('http') || cover.startsWith('/')) return cover;
        return `/api/marketplace/${template.slug}/media/${cover}`;
    };

    // Rotate placeholder prompts
    useEffect(() => {
        const interval = setInterval(() => {
            setPlaceholderIndex((prev) => (prev + 1) % PLACEHOLDER_PROMPTS.length);
        }, 3000);
        return () => clearInterval(interval);
    }, []);

    const handleSend = (override?: string, attachments?: ChatAttachment[]) => {
        const nextInput = override ?? input;
        if (!nextInput.trim() || isLoading) return;

        // Pre-validate
        const result = sanitizePrompt(nextInput);
        if (!result.isValid) {
            alert(result.error);
            return;
        }

        onSendMessage(result.sanitizedPrompt, attachments);
        setInput('');
    };

    // ----------------------------------------------------------------------
    // VIEW: LANDING (Hero Input)
    // ----------------------------------------------------------------------
    if (viewState === ViewState.LANDING) {
        return (
            <div className="build-landing flex-1 flex flex-col h-full w-full overflow-y-scroll custom-scrollbar bg-transparent relative selection:bg-primary selection:text-primary-foreground">

	                {/* HERO SECTION - Leave a small peek for projects below */}
	                <div className="build-landing__hero min-h-[calc(100dvh-200px)] flex flex-col items-center justify-center p-6 relative z-10">
                        <div className="build-landing__grid absolute inset-0 pointer-events-none select-none" />
                        <div className="build-landing__ambient absolute inset-0 pointer-events-none select-none" />

                    <div className="build-landing__hero-inner w-full max-w-3xl flex flex-col items-center gap-6 -mt-12">
                        <motion.div
                            initial={{ opacity: 0, y: 20, filter: "blur(10px)" }}
                            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                            transition={{ duration: 0.8, ease: "easeOut", delay: 0.2 }}
                            className="build-landing__hero-copy space-y-4 text-center"
                        >
                            <h1 className="build-landing__title text-[2.3rem] md:text-[2.2rem] lg:text-[2.55rem] xl:text-[2.75rem] font-bold tracking-tight text-foreground lg:whitespace-nowrap">
                                What will you <span className="build-landing__title-accent italic pl-1 pr-2">build</span> today?
                            </h1>
                            <p className="build-landing__subtitle text-lg text-muted-foreground max-w-xl mx-auto leading-relaxed font-medium">
                                Create stunning apps & websites by chatting with AI.
                            </p>
                        </motion.div>

                        {/* Main Input Box */}
                        <motion.div
                            initial={{ y: -20 }}
                            animate={{ y: 0 }}
                            transition={{ duration: 0.8, ease: "easeOut", delay: 0.4 }}
                            className="build-landing__input-wrap w-full max-w-3xl relative group mt-4"
                        >
                            <ChatInputBox
                                value={input}
                                onChange={setInput}
                                onSend={(value, attachments) => handleSend(value, attachments)}
                                placeholder={inputPlaceholder || PLACEHOLDER_PROMPTS[placeholderIndex]}
                                maxInputChars={MAX_INPUT_CHARS}
                                maxContextChars={MAX_CONTEXT_CHARS}
                                isLoading={isLoading}
                                projects={projects}
                                currentFiles={currentFiles}
                                selectedModel={selectedModel}
                                onSelectModel={(model) => onSelectModel?.(model)}
                                configuredProviders={configuredProviders}
                                onApiKeysClick={onApiKeysClick}
                                variant='hero'
                            />
                        </motion.div>

                    </div>
                </div>

	                {/* PROJECTS SECTION (Below Fold) */}
                {
                    (landingProjects.length > 0 || templatesLoading || templatesError || trendingTemplates.length > 0 || freeTemplates.length > 0 || proTemplates.length > 0) && (
                        <div id="masterpieces" className="build-landing__lower w-full max-w-7xl mx-auto px-6 pb-24 pt-3 space-y-10">
                            {landingProjects.length > 0 ? (
                                <section>
                                <div className="mb-3 flex items-end justify-between gap-4">
                                    <div className="min-w-0">
                                        <p className="text-xs font-bold tracking-wide text-foreground">
                                            PROJECTS
                                        </p>
                                    </div>
                                    {canExpandLandingProjects ? (
                                        <button
                                            type="button"
                                            onClick={() => setShowAllLandingProjects((prev) => !prev)}
                                            className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                                        >
                                            {showAllLandingProjects ? 'Show less' : `Show all (${landingProjects.length})`}
                                            <Icons.ChevronDown
                                                size={12}
                                                className={`micro ${showAllLandingProjects ? 'rotate-180' : ''}`}
                                            />
                                        </button>
                                    ) : null}
                                </div>

	                                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                    {visibleLandingProjects.map((project, index) => (
                                            <motion.div
                                                key={project.id}
                                                initial={{ opacity: 0, y: 20 }}
                                                animate={{ opacity: 1, y: 0 }}
                                                transition={{ duration: 0.5, delay: index * 0.1 }}
                                                onClick={() => onSelectProject && onSelectProject(project.id)}
                                                onKeyDown={(event) => {
                                                    if (!onSelectProject) return;
                                                    if (event.key === 'Enter' || event.key === ' ') {
                                                        event.preventDefault();
                                                        onSelectProject(project.id);
                                                    }
                                                }}
                                                role="button"
                                                tabIndex={0}
                                                className="group block cursor-pointer space-y-3 focus-visible:outline-none"
                                            >
                                            {/* Project Preview */}
                                            <div
                                                className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-border/70 bg-muted shadow-sm transition duration-300 group-hover:-translate-y-0.5 group-hover:shadow-lg"
                                            >
                                                {project.thumbnailUrl ? (
                                                    <CoverMedia
                                                        src={project.thumbnailUrl}
                                                        alt={`Preview of ${project.name}`}
                                                        className="bg-black"
                                                        fit="cover"
                                                    />
                                                ) : (
                                                    <div className="flex h-full items-center justify-center text-muted-foreground">
                                                        <div className="flex flex-col items-center gap-2 text-center">
                                                            <Icons.Layout size={40} />
                                                            <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-muted-foreground/80">
                                                                Preview pending
                                                            </span>
                                                        </div>
                                                    </div>
                                                )}
                                            </div>

                                            {/* Project Info */}
                                            <div className="space-y-2 px-4">
                                                <div className="flex items-start justify-between gap-3">
                                                    <div className="min-w-0">
                                                        <h3 className="min-w-0 line-clamp-1 text-xl font-semibold leading-tight tracking-tight">
                                                            {project.name}
                                                        </h3>
                                                    </div>

                                                    <div className="flex items-center gap-1">
                                                        {onPinProject && (
                                                            <button
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    onPinProject(project.id, !project.isPinned);
                                                                }}
                                                                className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold shadow-sm transition ${project.isPinned
                                                                    ? 'bg-lime-300 text-black'
                                                                    : 'bg-muted text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-foreground'
                                                                    }`}
                                                                title={project.isPinned ? 'Unpin Project' : 'Pin Project'}
                                                            >
                                                                <span className="inline-flex items-center gap-1">
                                                                    <Icons.Pin size={12} className={project.isPinned ? 'fill-current' : ''} />
                                                                    {project.isPinned ? 'Pinned' : 'Pin'}
                                                                </span>
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>

                                                <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                                                    <div className="flex min-w-0 items-center gap-2 text-xs">
                                                        <span className="text-muted-foreground">updated</span>
                                                        <span className="truncate text-sm font-normal text-muted-foreground">
                                                            {new Date(project.lastModified).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                                                        </span>
                                                    </div>
                                                </div>
                                            </div>
                                        </motion.div>
                                    ))}
                            </div>
                                </section>
                            ) : null}

                            {templatesLoading ? (
                                <div className="rounded-2xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">
                                    Loading templates...
                                </div>
                            ) : null}

                            {templatesError ? (
                                <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                                    {templatesError}
                                </div>
                            ) : null}

                            {trendingTemplates.length > 0 ? (
                                <section>
                                    <div className="mb-3 flex items-end justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-xs font-bold tracking-wide text-foreground">
                                                TRENDING
                                            </p>
                                        </div>
                                        {canExpandTrendingTemplates ? (
                                            <button
                                                type="button"
                                                onClick={() => setShowAllTrendingTemplates((prev) => !prev)}
                                                className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                                            >
                                                {showAllTrendingTemplates ? 'Show less' : `Show all (${trendingTemplates.length})`}
                                                <Icons.ChevronDown
                                                    size={12}
                                                    className={`micro ${showAllTrendingTemplates ? 'rotate-180' : ''}`}
                                                />
                                            </button>
                                        ) : null}
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                        {visibleTrendingTemplates.map((template, index) => {
                                            const coverSrc = resolveTemplateCoverSrc(template);
                                            const author = template.author?.trim() || 'Marketplace';
                                            const authorInitial = author.slice(0, 1).toUpperCase();
                                            return (
                                                <motion.div
                                                    key={`trending-${template.slug}`}
                                                    initial={{ opacity: 0, y: 20 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    transition={{ duration: 0.5, delay: index * 0.1 }}
                                                    className="group block cursor-pointer space-y-3 focus-visible:outline-none"
                                                    onClick={() => openTemplate(template.slug)}
                                                    onKeyDown={(event) => {
                                                        if (event.key === 'Enter' || event.key === ' ') {
                                                            event.preventDefault();
                                                            openTemplate(template.slug);
                                                        }
                                                    }}
                                                    role="button"
                                                    tabIndex={0}
                                                >
                                                    <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-border/70 bg-muted shadow-sm transition duration-300 group-hover:-translate-y-0.5 group-hover:shadow-lg">
                                                        {coverSrc ? (
                                                            <CoverMedia src={coverSrc} alt={template.name} />
                                                        ) : (
                                                            <div className="flex h-full items-center justify-center text-muted-foreground">
                                                                <Icons.Layout size={48} />
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="space-y-2 px-4">
                                                        <div className="flex items-start justify-between gap-3">
                                                            <h3 className="min-w-0 line-clamp-1 text-xl font-semibold leading-tight tracking-tight">{template.name}</h3>
                                                            {template.premium ? (
                                                                <span className="inline-flex shrink-0 rounded-full bg-lime-300 px-2.5 py-0.5 text-xs font-semibold text-black shadow-sm">
                                                                    PRO
                                                                </span>
                                                            ) : null}
                                                        </div>

                                                        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                                                            <div className="flex min-w-0 items-center gap-2 text-xs">
                                                                <span className="text-muted-foreground">by</span>
                                                                {template.authorAvatarUrl ? (
                                                                    <img
                                                                        src={template.authorAvatarUrl}
                                                                        alt={author}
                                                                        className="h-5 w-5 rounded-full object-cover"
                                                                        referrerPolicy="no-referrer"
                                                                        loading="lazy"
                                                                    />
                                                                ) : (
                                                                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground">
                                                                        {authorInitial}
                                                                    </span>
                                                                )}
                                                                <span className="truncate text-sm font-normal text-muted-foreground">
                                                                    {author}
                                                                </span>
                                                            </div>

                                                            <EngagementMetrics
                                                                views={template.viewsCount}
                                                                remixes={template.remixesCount}
                                                                tone="default"
                                                            />
                                                        </div>
                                                    </div>
                                                </motion.div>
                                            );
                                        })}
                                    </div>
                                </section>
                            ) : null}

                            {freeTemplates.length > 0 ? (
                                <section>
                                    <div className="mb-3 flex items-end justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-xs font-bold tracking-wide text-foreground">
                                                FREE TEMPLATES
                                            </p>
                                        </div>
                                        {canExpandFreeTemplates ? (
                                            <button
                                                type="button"
                                                onClick={() => setShowAllFreeTemplates((prev) => !prev)}
                                                className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                                            >
                                                {showAllFreeTemplates ? 'Show less' : `Show all (${freeTemplates.length})`}
                                                <Icons.ChevronDown
                                                    size={12}
                                                    className={`micro ${showAllFreeTemplates ? 'rotate-180' : ''}`}
                                                />
                                            </button>
                                        ) : null}
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                        {visibleFreeTemplates.map((template, index) => {
                                            const coverSrc = resolveTemplateCoverSrc(template);
                                            const author = template.author?.trim() || 'Marketplace';
                                            const authorInitial = author.slice(0, 1).toUpperCase();
                                            return (
                                                <motion.div
                                                    key={`free-${template.slug}`}
                                                    initial={{ opacity: 0, y: 20 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    transition={{ duration: 0.5, delay: index * 0.1 }}
                                                    className="group block cursor-pointer space-y-3 focus-visible:outline-none"
                                                    onClick={() => openTemplate(template.slug)}
                                                    onKeyDown={(event) => {
                                                        if (event.key === 'Enter' || event.key === ' ') {
                                                            event.preventDefault();
                                                            openTemplate(template.slug);
                                                        }
                                                    }}
                                                    role="button"
                                                    tabIndex={0}
                                                >
                                                    <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-border/70 bg-muted shadow-sm transition duration-300 group-hover:-translate-y-0.5 group-hover:shadow-lg">
                                                        {coverSrc ? (
                                                            <CoverMedia src={coverSrc} alt={template.name} />
                                                        ) : (
                                                            <div className="flex h-full items-center justify-center text-muted-foreground">
                                                                <Icons.Layout size={48} />
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="space-y-2 px-4">
                                                        <div className="flex items-start justify-between gap-3">
                                                            <h3 className="min-w-0 line-clamp-1 text-xl font-semibold leading-tight tracking-tight">{template.name}</h3>
                                                        </div>

                                                        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                                                            <div className="flex min-w-0 items-center gap-2 text-xs">
                                                                <span className="text-muted-foreground">by</span>
                                                                {template.authorAvatarUrl ? (
                                                                    <img
                                                                        src={template.authorAvatarUrl}
                                                                        alt={author}
                                                                        className="h-5 w-5 rounded-full object-cover"
                                                                        referrerPolicy="no-referrer"
                                                                        loading="lazy"
                                                                    />
                                                                ) : (
                                                                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground">
                                                                        {authorInitial}
                                                                    </span>
                                                                )}
                                                                <span className="truncate text-sm font-normal text-muted-foreground">
                                                                    {author}
                                                                </span>
                                                            </div>

                                                            <EngagementMetrics
                                                                views={template.viewsCount}
                                                                remixes={template.remixesCount}
                                                                tone="default"
                                                            />
                                                        </div>
                                                    </div>
                                                </motion.div>
                                            );
                                        })}
                                    </div>
                                </section>
                            ) : null}

                            {proTemplates.length > 0 ? (
                                <section>
                                    <div className="mb-3 flex items-end justify-between gap-4">
                                        <div className="min-w-0">
                                            <p className="text-xs font-bold tracking-wide text-foreground">
                                                PRO TEMPLATES
                                            </p>
                                        </div>
                                        {canExpandProTemplates ? (
                                            <button
                                                type="button"
                                                onClick={() => setShowAllProTemplates((prev) => !prev)}
                                                className="inline-flex items-center gap-1 rounded-lg border border-border bg-card px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                                            >
                                                {showAllProTemplates ? 'Show less' : `Show all (${proTemplates.length})`}
                                                <Icons.ChevronDown
                                                    size={12}
                                                    className={`micro ${showAllProTemplates ? 'rotate-180' : ''}`}
                                                />
                                            </button>
                                        ) : null}
                                    </div>

                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                        {visibleProTemplates.map((template, index) => {
                                            const coverSrc = resolveTemplateCoverSrc(template);
                                            const author = template.author?.trim() || 'Marketplace';
                                            const authorInitial = author.slice(0, 1).toUpperCase();
                                            return (
                                                <motion.div
                                                    key={`pro-${template.slug}`}
                                                    initial={{ opacity: 0, y: 20 }}
                                                    animate={{ opacity: 1, y: 0 }}
                                                    transition={{ duration: 0.5, delay: index * 0.1 }}
                                                    className="group block cursor-pointer space-y-3 focus-visible:outline-none"
                                                    onClick={() => openTemplate(template.slug)}
                                                    onKeyDown={(event) => {
                                                        if (event.key === 'Enter' || event.key === ' ') {
                                                            event.preventDefault();
                                                            openTemplate(template.slug);
                                                        }
                                                    }}
                                                    role="button"
                                                    tabIndex={0}
                                                >
                                                    <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-border/70 bg-muted shadow-sm transition duration-300 group-hover:-translate-y-0.5 group-hover:shadow-lg">
                                                        {coverSrc ? (
                                                            <CoverMedia src={coverSrc} alt={template.name} />
                                                        ) : (
                                                            <div className="flex h-full items-center justify-center text-muted-foreground">
                                                                <Icons.Layout size={48} />
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="space-y-2 px-4">
                                                        <div className="flex items-start justify-between gap-3">
                                                            <h3 className="min-w-0 line-clamp-1 text-xl font-semibold leading-tight tracking-tight">{template.name}</h3>
                                                            <span className="inline-flex shrink-0 rounded-full bg-lime-300 px-2.5 py-0.5 text-xs font-semibold text-black shadow-sm">
                                                                    PRO
                                                                </span>
                                                        </div>

                                                        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                                                            <div className="flex min-w-0 items-center gap-2 text-xs">
                                                                <span className="text-muted-foreground">by</span>
                                                                {template.authorAvatarUrl ? (
                                                                    <img
                                                                        src={template.authorAvatarUrl}
                                                                        alt={author}
                                                                        className="h-5 w-5 rounded-full object-cover"
                                                                        referrerPolicy="no-referrer"
                                                                        loading="lazy"
                                                                    />
                                                                ) : (
                                                                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground">
                                                                        {authorInitial}
                                                                    </span>
                                                                )}
                                                                <span className="truncate text-sm font-normal text-muted-foreground">
                                                                    {author}
                                                                </span>
                                                            </div>

                                                            <EngagementMetrics
                                                                views={template.viewsCount}
                                                                remixes={template.remixesCount}
                                                                tone="default"
                                                            />
                                                        </div>
                                                    </div>
                                                </motion.div>
                                            );
                                        })}
                                    </div>
                                </section>
                            ) : null}
                        </div>
                    )
                }
                <SiteFooter forceVisible />
            </div >
        );
    }

    // ----------------------------------------------------------------------

    return null;
};

