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

const PROJECT_PREVIEW_FRAME = { width: 1280, height: 720 } as const;

function ProjectPreview({ srcDoc, title }: { srcDoc: string; title: string }) {
    const [scale, setScale] = useState(0.25);
    const hostRef = React.useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        const el = hostRef.current;
        if (!el) return;

        const compute = () => {
            const rect = el.getBoundingClientRect();
            const w = Math.max(1, rect.width);
            const h = Math.max(1, rect.height);
            const next = Math.min(
                1,
                Math.max(
                    w / PROJECT_PREVIEW_FRAME.width,
                    h / PROJECT_PREVIEW_FRAME.height
                )
            );
            setScale(Math.max(0.05, Math.min(1, next)));
        };

        compute();
        if (typeof ResizeObserver === 'undefined') return;
        const ro = new ResizeObserver(() => compute());
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    return (
        <div ref={hostRef} className="absolute inset-0 overflow-hidden bg-white">
            <div
                className="absolute left-1/2 top-1/2"
                style={{
                    width: PROJECT_PREVIEW_FRAME.width,
                    height: PROJECT_PREVIEW_FRAME.height,
                    transform: `translate(-50%, -50%) scale(${scale})`,
                    transformOrigin: 'center',
                }}
            >
                <iframe
                    srcDoc={srcDoc}
                    sandbox="allow-scripts"
                    className="border-none bg-white"
                    style={{ width: PROJECT_PREVIEW_FRAME.width, height: PROJECT_PREVIEW_FRAME.height }}
                    tabIndex={-1}
                    loading="lazy"
                    title={title}
                />
            </div>
        </div>
    );
}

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
        onDeleteProject,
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
    const hasProjectContext = currentFiles.length > 0;
    const emptyStateMessage = hasProjectContext
        ? 'What do you want to change on this page? I can update layout, copy, sections, and styling.'
        : 'What do you want to create? I can generate a live preview of your app.';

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
            <div className="flex-1 flex flex-col h-full w-full overflow-y-scroll custom-scrollbar bg-transparent relative selection:bg-primary selection:text-primary-foreground">

                {/* Subtle glassy spotlight */}
                <div className="absolute inset-0 overflow-hidden pointer-events-none select-none">
                    <div
                        className="absolute -top-24 left-1/2 -translate-x-1/2 h-[440px] w-[760px] rounded-[999px] opacity-45 blur-3xl"
                        style={{
                            background: 'radial-gradient(circle at 30% 30%, var(--bg-spot-1), transparent 60%), radial-gradient(circle at 70% 10%, var(--bg-spot-2), transparent 60%)',
                        }}
                    />
                </div>

	                {/* HERO SECTION - Leave a small peek for projects below */}
	                <div className="min-h-[calc(100vh-140px)] flex flex-col items-center justify-center p-6 relative z-10">

                    <div className="w-full max-w-3xl flex flex-col items-center gap-6 -mt-12">


                        {/* Hero Text */}
                        <motion.div
                            initial={{ opacity: 0, y: 20, filter: "blur(10px)" }}
                            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                            transition={{ duration: 0.8, ease: "easeOut", delay: 0.2 }}
                            className="space-y-4 text-center"
                        >
                            <h1 className="text-3xl md:text-4xl lg:text-5xl font-bold tracking-tight text-foreground">
                                What will you <span className="bg-clip-text text-transparent bg-gradient-to-t from-primary to-foreground italic pl-1 pr-3 mr-1">build</span> today?
                            </h1>
                            <p className="text-lg text-muted-foreground max-w-xl mx-auto leading-relaxed font-medium">
                                Create stunning apps & websites by chatting with AI.
                            </p>
                        </motion.div>

                        {/* Main Input Box */}
                        <motion.div
                            initial={{ y: -20 }}
                            animate={{ y: 0 }}
                            transition={{ duration: 0.8, ease: "easeOut", delay: 0.4 }}
                            className="w-full max-w-2xl relative group mt-4"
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
                        <div id="masterpieces" className="w-full max-w-7xl mx-auto px-6 pb-24 pt-3 space-y-10">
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
                                                whileInView={{ opacity: 1, y: 0 }}
                                            viewport={{ once: true, margin: "-50px" }}
                                            transition={{ duration: 0.5, delay: index * 0.1 }}
                                            className="group relative flex flex-col h-[320px] overflow-hidden rounded-2xl glass-strong glass-border glass-shadow micro hover:-translate-y-0.5"
                                        >
                                            {/* Project Preview */}
                                            <div
                                                onClick={() => onSelectProject && onSelectProject(project.id)}
                                                className="relative h-[65%] w-full overflow-hidden bg-muted border-b border-border cursor-pointer"
                                            >
                                                {project.previewCode ? (
                                                    <div className="w-full h-full relative pointer-events-none select-none">
                                                        <ProjectPreview
                                                            srcDoc={project.previewCode}
                                                            title={`Preview of ${project.name}`}
                                                        />
                                                        {/* Overlay to ensure clicks go to parent */}
                                                        <div className="absolute inset-0 bg-transparent"></div>
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center justify-center h-full text-muted-foreground">
                                                        <Icons.Layout size={48} />
                                                    </div>
                                                )}
                                            </div>

                                            {/* Project Info */}
                                            <div className="flex-1 p-5 flex flex-col justify-between">
                                                <div className="flex items-start justify-between gap-2">
                                                    <div onClick={() => onSelectProject && onSelectProject(project.id)} className="cursor-pointer">
                                                        <h3 className="text-lg font-bold text-foreground leading-tight line-clamp-1 micro">
                                                            {project.name}
                                                        </h3>
                                                        <p className="text-xs text-muted-foreground font-mono mt-1">
                                                            {new Date(project.lastModified).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                                                        </p>
                                                    </div>

                                                    <div className="flex items-center gap-1">
                                                        {/* Pin Button */}
                                                        {onPinProject && (
                                                            <button
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    onPinProject(project.id, !project.isPinned);
                                                                }}
                                                                className={`p-2 rounded-lg micro ${project.isPinned
                                                                    ? 'text-foreground bg-muted'
                                                                    : 'text-muted-foreground hover:text-foreground hover:bg-muted opacity-0 group-hover:opacity-100'
                                                                    }`}
                                                                title={project.isPinned ? 'Unpin Project' : 'Pin Project'}
                                                            >
                                                                <Icons.Pin size={16} className={project.isPinned ? 'fill-current' : ''} />
                                                            </button>
                                                        )}

                                                        {onDeleteProject && (
                                                            <button
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    onDeleteProject(project.id);
                                                                }}
                                                                className="p-2 text-muted-foreground hover:text-red-500 hover:bg-red-500/10 rounded-lg micro opacity-0 group-hover:opacity-100"
                                                                title="Delete Project"
                                                            >
                                                                <Icons.Trash size={16} />
                                                            </button>
                                                        )}
                                                    </div>
                                                </div>

                                                <div
                                                    onClick={() => onSelectProject && onSelectProject(project.id)}
                                                    className="flex items-center justify-between mt-2 cursor-pointer"
                                                >
                                                    <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground uppercase tracking-wider">
                                                        <Icons.FileGeneric size={12} />
                                                        <span>{project.files.length} Files</span>
                                                    </div>
                                                    <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center group-hover:bg-primary group-hover:text-primary-foreground text-muted-foreground micro">
                                                        <Icons.ChevronRight size={14} />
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
                                            return (
                                                <motion.div
                                                    key={`trending-${template.slug}`}
                                                    initial={{ opacity: 0, y: 20 }}
                                                    whileInView={{ opacity: 1, y: 0 }}
                                                    viewport={{ once: true, margin: "-50px" }}
                                                    transition={{ duration: 0.5, delay: index * 0.1 }}
                                                    className="group relative flex h-[320px] cursor-pointer flex-col overflow-hidden rounded-2xl glass-strong glass-border glass-shadow micro hover:-translate-y-0.5"
                                                    onClick={() => openTemplate(template.slug)}
                                                >
                                                    <div className="relative h-[65%] w-full overflow-hidden border-b border-border bg-muted">
                                                        {coverSrc ? (
                                                            <CoverMedia src={coverSrc} alt={template.name} />
                                                        ) : (
                                                            <div className="flex h-full items-center justify-center text-muted-foreground">
                                                                <Icons.Layout size={48} />
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="flex flex-1 flex-col justify-between p-5">
                                                        <div>
                                                            <div className="flex items-center justify-between gap-2">
                                                                <h3 className="line-clamp-1 text-lg font-bold leading-tight text-foreground micro">{template.name}</h3>
                                                                <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${template.premium ? 'bg-primary/15 text-primary' : 'bg-muted text-muted-foreground'}`}>
                                                                    {template.premium ? 'PRO' : 'FREE'}
                                                                </span>
                                                            </div>
                                                            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{template.description || 'Template'}</p>
                                                        </div>
                                                        <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground">
                                                            <span>{template.author || 'Marketplace'}</span>
                                                            <span>{typeof template.downloadsCount === 'number' ? `${template.downloadsCount} downloads` : `${template.fileCount} files`}</span>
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
                                            return (
                                                <motion.div
                                                    key={`free-${template.slug}`}
                                                    initial={{ opacity: 0, y: 20 }}
                                                    whileInView={{ opacity: 1, y: 0 }}
                                                    viewport={{ once: true, margin: "-50px" }}
                                                    transition={{ duration: 0.5, delay: index * 0.1 }}
                                                    className="group relative flex h-[320px] cursor-pointer flex-col overflow-hidden rounded-2xl glass-strong glass-border glass-shadow micro hover:-translate-y-0.5"
                                                    onClick={() => openTemplate(template.slug)}
                                                >
                                                    <div className="relative h-[65%] w-full overflow-hidden border-b border-border bg-muted">
                                                        {coverSrc ? (
                                                            <CoverMedia src={coverSrc} alt={template.name} />
                                                        ) : (
                                                            <div className="flex h-full items-center justify-center text-muted-foreground">
                                                                <Icons.Layout size={48} />
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="flex flex-1 flex-col justify-between p-5">
                                                        <div>
                                                            <h3 className="line-clamp-1 text-lg font-bold leading-tight text-foreground micro">{template.name}</h3>
                                                            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{template.description || 'Template'}</p>
                                                        </div>
                                                        <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground">
                                                            <span>{template.author || 'Marketplace'}</span>
                                                            <span>{typeof template.viewsCount === 'number' ? `${template.viewsCount} views` : `${template.fileCount} files`}</span>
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
                                            return (
                                                <motion.div
                                                    key={`pro-${template.slug}`}
                                                    initial={{ opacity: 0, y: 20 }}
                                                    whileInView={{ opacity: 1, y: 0 }}
                                                    viewport={{ once: true, margin: "-50px" }}
                                                    transition={{ duration: 0.5, delay: index * 0.1 }}
                                                    className="group relative flex h-[320px] cursor-pointer flex-col overflow-hidden rounded-2xl glass-strong glass-border glass-shadow micro hover:-translate-y-0.5"
                                                    onClick={() => openTemplate(template.slug)}
                                                >
                                                    <div className="relative h-[65%] w-full overflow-hidden border-b border-border bg-muted">
                                                        {coverSrc ? (
                                                            <CoverMedia src={coverSrc} alt={template.name} />
                                                        ) : (
                                                            <div className="flex h-full items-center justify-center text-muted-foreground">
                                                                <Icons.Layout size={48} />
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="flex flex-1 flex-col justify-between p-5">
                                                        <div>
                                                            <div className="flex items-center justify-between gap-2">
                                                                <h3 className="line-clamp-1 text-lg font-bold leading-tight text-foreground micro">{template.name}</h3>
                                                                <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
                                                                    PRO
                                                                </span>
                                                            </div>
                                                            <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{template.description || 'Template'}</p>
                                                        </div>
                                                        <div className="mt-3 flex items-center justify-between text-[11px] text-muted-foreground">
                                                            <span>{template.author || 'Marketplace'}</span>
                                                            <span>PRO</span>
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

