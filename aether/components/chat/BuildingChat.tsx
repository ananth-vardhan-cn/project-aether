import React, { useMemo, useState, useRef, useEffect } from 'react';
import dynamic from 'next/dynamic';
import { MessageRole, ViewState, AI_MODELS, type ChatAttachment } from '../../types';
import { Icons } from '../ui/Icons';
import { sanitizePrompt, getPromptLimits } from '../../lib/sanitize';
import { BuildSummaryCard, PersistedActionsCard } from '../BuildCard';
import { AnimatePresence, motion } from 'framer-motion';
import { AssistantMessageActions } from './AssistantMessageActions';
import { SystemErrorCard } from './SystemErrorCard';
import { ChatInputBox } from './ChatInputBox';
import { SiteFooter } from '@/components/site-footer';
import type { MarketplaceTemplate } from '@/lib/marketplace-types';
import type { ChatInterfaceProps } from './chatInterfaceTypes';

const VersionHistoryView = dynamic(
    () => import('./VersionHistoryView').then((mod) => mod.VersionHistoryView),
    { ssr: false }
);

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

export const BuildingChat: React.FC<ChatInterfaceProps> = (props) => {
    const {
        messages,
        onSendMessage,
        viewState,
        isLoading,
        generationSteps,
        projects = [],
        onSelectProject,
        onDeleteProject,
        onPinProject,
        versions = [],
        versionsLoading = false,
        currentFiles = [],
        onRevert,
        showVersionHistory = false,
        onPreviewVersion,
        previewingVersionId = null,
        buildPlan = '',
        pendingError = null,
        onAutoFix,
        onDismissError,
        isAutoFixing = false,
        generationError = null,
        onRetryGeneration,
        onDismissGenerationError,
        selectedModel = AI_MODELS[0],
        onSelectModel,
        configuredProviders = { gemini: true, anthropic: false, openai: false },
        onApiKeysClick,
        onEditMessage,
        inputPlaceholder,
        quickPrompts = [],
    } = props;
    const [input, setInput] = useState('');
    const [placeholderIndex, setPlaceholderIndex] = useState(0);
    const [editingMessage, setEditingMessage] = useState<{ id: string; content: string } | null>(null);
    const [editText, setEditText] = useState('');
    const [expandedUserMessages, setExpandedUserMessages] = useState<Record<string, boolean>>({});
    const [showAllLandingProjects, setShowAllLandingProjects] = useState(false);
    const [templatesLoading, setTemplatesLoading] = useState(false);
    const [templatesError, setTemplatesError] = useState<string | null>(null);
    const [trendingTemplates, setTrendingTemplates] = useState<MarketplaceTemplate[]>([]);
    const [latestTemplates, setLatestTemplates] = useState<MarketplaceTemplate[]>([]);
    const [showAllTrendingTemplates, setShowAllTrendingTemplates] = useState(false);
    const [showAllFreeTemplates, setShowAllFreeTemplates] = useState(false);
    const [showAllProTemplates, setShowAllProTemplates] = useState(false);
    const scrollRef = useRef<HTMLDivElement>(null);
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

    useEffect(() => {
        if (scrollRef.current && viewState === ViewState.BUILDING) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
        }
    }, [messages, generationSteps, isLoading, viewState]);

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

    const getMessageStyles = (role: MessageRole) => { 
        switch (role) { 
            case MessageRole.USER: 
                return { 
                    container: 'flex-row-reverse', 
                    bubble: 'bg-muted text-foreground rounded-2xl border border-border', 
                }; 
            case MessageRole.SYSTEM: 
                return { 
                    container: 'flex-row', 
                    bubble: 'bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-200 rounded-2xl rounded-tl-sm', 
                }; 
            default: // ASSISTANT 
                return { 
                    container: 'flex-row', 
                    bubble: 'bg-card text-card-foreground rounded-2xl shadow-sm', 
                }; 
        } 
    }; 

    // Check if this is the first assistant message in the conversation
    const isFirstAssistantMessage = (index: number) => {
        for (let i = 0; i < index; i++) {
            if (messages[i].role === MessageRole.ASSISTANT) return false;
        }
        return messages[index]?.role === MessageRole.ASSISTANT;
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
                                                        <iframe
                                                            srcDoc={project.previewCode}
                                                            sandbox="allow-scripts"
                                                            className="w-full h-full border-none bg-white"
                                                            tabIndex={-1}
                                                            loading="lazy"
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
                                                            // eslint-disable-next-line @next/next/no-img-element
                                                            <img src={coverSrc} alt={template.name} className="h-full w-full object-cover" loading="lazy" />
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
                                                            // eslint-disable-next-line @next/next/no-img-element
                                                            <img src={coverSrc} alt={template.name} className="h-full w-full object-cover" loading="lazy" />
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
                                                            // eslint-disable-next-line @next/next/no-img-element
                                                            <img src={coverSrc} alt={template.name} className="h-full w-full object-cover" loading="lazy" />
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
    // VIEW: SIDEBAR CHAT (Building Mode) 
    // ---------------------------------------------------------------------- 
    return ( 
        <div className="flex flex-col h-full w-full bg-background text-foreground relative z-20"> 
 
            {/* Version History View OR Messages Area */} 
            {showVersionHistory ? ( 
                <VersionHistoryView 
                    versions={versions}
                    versionsLoading={versionsLoading}
                    currentFiles={currentFiles}
                    onRevert={onRevert}
                    onPreviewVersion={onPreviewVersion}
                    previewingVersionId={previewingVersionId}
                />
            ) : (
                <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-2 scrollbar-hide pb-32"> 
                    {/* Empty state placeholder when no messages */} 
                    {messages.length === 0 && !isLoading && ( 
                        <div className="flex-1 flex flex-col items-center justify-center h-full text-center py-16"> 
                            <p className="text-sm text-muted-foreground max-w-xs leading-relaxed"> 
                                {emptyStateMessage}
                            </p> 
                        </div> 
                    )} 

                    {messages.map((msg, index) => {
                        const style = getMessageStyles(msg.role);
                        const showAetherLabel = isFirstAssistantMessage(index);

                        return (
                            <React.Fragment key={msg.id}>
                                {/* User message - no avatar, right-aligned */}
                                {msg.role === MessageRole.USER && (
                                    <div className="flex flex-col items-end animate-in fade-in slide-in-from-bottom-2 duration-300 group/usermsg">
                                        {/* Inline Edit Card - styled like modal but inline */}
                                        {editingMessage?.id === msg.id ? ( 
                                            <motion.div 
                                                initial={{ opacity: 0, scale: 0.98 }} 
                                                animate={{ opacity: 1, scale: 1 }} 
                                                className="w-full glass-strong glass-border glass-shadow rounded-2xl overflow-hidden" 
                                            > 
                                                {/* Header */} 
                                                <div className="flex items-center justify-between px-5 py-3 border-b border-border"> 
                                                    <h3 className="text-sm font-semibold text-foreground">Edit Message</h3> 
                                                    <button 
                                                        onClick={() => { 
                                                            setEditingMessage(null); 
                                                            setEditText(''); 
                                                        }} 
                                                        className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-full micro" 
                                                    > 
                                                        <Icons.X size={16} /> 
                                                    </button> 
                                                </div> 
 
                                                {/* Content */} 
                                                <div className="p-4"> 
                                                    <p className="text-xs text-muted-foreground mb-3"> 
                                                        Editing will remove all responses after this and regenerate. 
                                                    </p> 
                                                    <textarea 
                                                        value={editText} 
                                                        onChange={(e) => setEditText(e.target.value)} 
                                                        className="w-full rounded-2xl border border-border bg-background p-4 text-foreground text-sm resize-none outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 min-h-[100px] max-h-[250px] micro" 
                                                        placeholder="Edit your message..." 
                                                        autoFocus 
                                                        onKeyDown={(e) => { 
                                                            if (e.key === 'Escape') { 
                                                                setEditingMessage(null);
                                                                setEditText('');
                                                            }
                                                        }}
                                                    />
                                                </div> 
 
                                                {/* Footer */} 
                                                <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-border bg-background/40"> 
                                                    <button 
                                                        onClick={() => { 
                                                            setEditingMessage(null); 
                                                            setEditText(''); 
                                                        }} 
                                                        className="px-4 py-2 text-sm font-medium text-foreground bg-background border border-border rounded-full shadow-sm micro hover:bg-muted" 
                                                    > 
                                                        Cancel 
                                                    </button> 
                                                    <button 
                                                        onClick={() => { 
                                                            if (editingMessage && editText.trim() && onEditMessage) { 
                                                                onEditMessage(editingMessage.id, editText.trim());
                                                                setEditingMessage(null);
                                                                setEditText('');
                                                            }
                                                        }} 
                                                        disabled={!editText.trim() || editText.trim() === msg.content} 
                                                        className="px-4 py-2 text-sm font-medium bg-primary text-primary-foreground rounded-full hover:bg-primary/90 micro disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5 shadow-sm active:scale-[0.98]" 
                                                    > 
                                                        <Icons.Refresh size={12} /> 
                                                        Revert & Send 
                                                    </button> 
                                                </div> 
                                            </motion.div>
                                        ) : (
                                            <>
                                                <div className={`px-8 py-3.5 text-sm leading-relaxed ${style.bubble}`}>
                                                    {(() => {
                                                        const isExpanded = Boolean(expandedUserMessages[msg.id]);
                                                        const lineCount = String(msg.content || '').split(/\r?\n/).length;
                                                        const canExpand = lineCount > 4 || String(msg.content || '').length > 280;
                                                        const textClassName = `${isExpanded || !canExpand ? '' : 'line-clamp-4 '}whitespace-pre-wrap`;

                                                        return (
                                                            <>
                                                                <div className={textClassName}>
                                                                    {msg.content}
                                                                </div>
                                                                {canExpand ? (
                                                                    <div className="mt-2 flex justify-end">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => {
                                                                                setExpandedUserMessages((prev) => ({
                                                                                    ...prev,
                                                                                    [msg.id]: !isExpanded,
                                                                                }));
                                                                            }}
                                                                            className="rounded-full border border-black/20 px-2 py-1 text-xs font-semibold text-black hover:border-black/30 hover:bg-black/5 hover:text-black/80 dark:border-white/15 dark:text-white dark:hover:border-white/25 dark:hover:bg-white/5 dark:hover:text-white/80 micro"
                                                                            aria-expanded={isExpanded}
                                                                        >
                                                                            {isExpanded ? 'Show less' : 'Show more'}
                                                                        </button>
                                                                    </div>
                                                                ) : null}
                                                            </>
                                                        );
                                                    })()}
                                                </div>
                                                {msg.attachments?.length ? (
                                                    <div className='mt-2 flex flex-wrap justify-end gap-2'>
                                                        {msg.attachments.slice(0, 6).map((att) => (
                                                            <a
                                                                key={att.id}
                                                                href={att.url}
                                                                target='_blank'
                                                                rel='noreferrer'
                                                                className='group overflow-hidden rounded-xl border border-border bg-muted hover:bg-muted/70 micro'
                                                                title={att.name}
                                                            >
                                                                {att.kind === 'image' ? (
                                                                    // eslint-disable-next-line @next/next/no-img-element
                                                                    <img src={att.url} alt={att.name} className='h-16 w-24 object-cover' />
                                                                ) : (
                                                                    <div className='flex items-center gap-2 px-3 py-2 text-xs text-foreground'>
                                                                        <Icons.FileGeneric size={14} className='text-muted-foreground' />
                                                                        <span className='max-w-[220px] truncate font-medium'>{att.name}</span>
                                                                    </div>
                                                                )}
                                                            </a>
                                                        ))}
                                                        {msg.attachments.length > 6 ? (
                                                            <div className='px-3 py-2 text-xs text-muted-foreground rounded-xl border border-border bg-muted'>
                                                                +{msg.attachments.length - 6} more
                                                            </div>
                                                        ) : null}
                                                    </div>
                                                ) : null}
                                                {/* Action buttons - appear on hover */}
                                                <div className="flex items-center gap-1 mt-1 opacity-0 group-hover/usermsg:opacity-100 transition-all">
                                                    {/* Edit button */}
                                                    <button
                                                        onClick={() => {
                                                            setEditingMessage({ id: msg.id, content: msg.content });
                                                            setEditText(msg.content);
                                                        }}
                                                        className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg micro"
                                                        title="Edit message"
                                                        disabled={isLoading}
                                                    >
                                                        <Icons.Edit size={16} />
                                                    </button>
                                                    {/* Copy button */}
                                                    <button
                                                        onClick={async () => {
                                                            await navigator.clipboard.writeText(msg.content);
                                                        }}
                                                        className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-lg micro"
                                                        title="Copy message"
                                                    >
                                                        <Icons.Copy size={16} />
                                                    </button>
                                                </div>
                                            </>
                                        )}
                                    </div>
                                )}

                                {/* System message */}
                                {msg.role === MessageRole.SYSTEM && (
                                    <>
                                        {msg.isError ? (
                                            // Pass isFixing only for the last system error message when auto-fixing
                                            <SystemErrorCard
                                                error={msg.content}
                                                isFixing={isAutoFixing && isLoading && index === messages.length - 1}
                                            />
                                        ) : (
                                            <div className="flex animate-in fade-in slide-in-from-bottom-2 duration-300">
                                                <div className={`max-w-[85%] p-3.5 text-sm leading-relaxed ${style.bubble}`}>
                                                    {msg.content}
                                                </div>
                                            </div>
                                        )}
                                    </>
                                )}

                                {/* Assistant message - with Aether label on first message */}
                                {msg.role === MessageRole.ASSISTANT && (
                                    <div className="animate-in fade-in slide-in-from-bottom-2 duration-300 group/assistant">
                                        {/* Aether label - only on first assistant message */} 
                                        {showAetherLabel && ( 
                                            <div className="flex items-center gap-2 mb-2"> 
                                                <span className="text-base font-semibold tracking-tight text-foreground">Aether</span> 
                                            </div> 
                                        )} 
                                        {/* Thinking Time - only if available */} 
                                        {msg.thinkingTime && ( 
                                            <div className="flex items-center gap-1.5 mb-2 text-xs text-muted-foreground font-mono"> 
                                                <Icons.Lightbulb size={12} /> 
                                                <span>Thought for {msg.thinkingTime}s</span> 
                                            </div> 
                                        )} 

                                        {/* Message content */}
                                        <div className={`text-sm leading-relaxed ${style.bubble}`}>
                                            {msg.content}
                                        </div>

                                        {/* Show persisted actions for this message */}
                                        {msg.actions && msg.actions.length > 0 && (
                                            <div className="mt-3">
                                                <PersistedActionsCard actions={msg.actions} tokenCount={msg.tokenCount} />
                                            </div>
                                        )}

                                        {/* Show persisted build summary for this message */}
                                        {msg.buildSummary && (
                                            <div className="mt-3">
                                                <BuildSummaryCard summary={msg.buildSummary} />
                                            </div>
                                        )}

                                        {/* Action buttons - show on hover */}
                                        <AssistantMessageActions message={msg} onRevert={onRevert} versions={versions} />
                                    </div>
                                )}
                            </React.Fragment>
                        );
                    })}

                    {/* Live Generation - Plan and steps show during streaming */}
                    {isLoading && ( 
                        <div className="animate-in fade-in slide-in-from-bottom-2 duration-300"> 
                            {/* Aether label - hidden during auto-fix */} 
                            {!isAutoFixing && ( 
                                <div className="flex items-center gap-2 mb-3"> 
                                    <span className="text-base font-semibold tracking-tight text-foreground">Aether</span> 
                                </div> 
                            )} 
 
                            {/* Thinking state - shows before build plan or file steps appear, hidden during auto-fix */} 
                            {!isAutoFixing && !buildPlan && (generationSteps.length === 0 || (generationSteps.length === 1 && generationSteps[0].id === 'init')) && ( 
                                <div className="flex items-center gap-3 mb-4"> 
                                    <div className="w-5 h-5 rounded-full border-2 border-primary border-t-transparent animate-spin" /> 
                                    <span className="text-sm text-muted-foreground animate-pulse">Thinking...</span> 
                                </div> 
                            )} 
 
                            {/* Build plan - shows as soon as streamed */} 
                            {!isAutoFixing && buildPlan && ( 
                                <div className="text-sm text-foreground leading-relaxed mb-4"> 
                                    {buildPlan} 
                                </div> 
                            )} 

                            {/* Live file creation steps - only show when there are actual file steps */}
                            {generationSteps.length > 0 && !(generationSteps.length === 1 && generationSteps[0].id === 'init') && (
                                <div className="mt-3"> 
                                    {/* Header */} 
                                    <div className="flex items-center gap-3 mb-3"> 
                                        <div className="relative flex items-center justify-center w-5 h-5"> 
                                            <div className="absolute w-2.5 h-2.5 bg-primary rounded-full animate-ping opacity-40" /> 
                                            <div className="w-2 h-2 bg-primary rounded-full" /> 
                                        </div> 
                                        <span className="font-mono text-xs uppercase tracking-wider text-primary font-bold"> 
                                            Building Project 
                                        </span> 
                                        <span className="text-muted-foreground text-xs font-mono"> 
                                            {generationSteps.filter(s => s.status === 'completed').length}/{generationSteps.length} files 
                                        </span> 
                                    </div> 
 
                                    {/* Steps List */} 
                                    <div className="space-y-1.5 max-h-[350px] overflow-y-auto custom-scrollbar"> 
                                        {generationSteps.map((step) => ( 
                                            <div key={step.id} className="flex items-center gap-3 py-2 text-xs font-mono"> 
                                                <div className="w-5 h-5 flex items-center justify-center shrink-0"> 
                                                    {step.status === 'completed' ? ( 
                                                        <div className="w-5 h-5 rounded-full bg-emerald-500/20 flex items-center justify-center text-emerald-400"> 
                                                            <Icons.Check size={12} strokeWidth={3} /> 
                                                        </div> 
                                                    ) : step.status === 'in-progress' ? ( 
                                                        <div className="w-5 h-5 rounded-full border-2 border-primary border-t-transparent animate-spin" /> 
                                                    ) : ( 
                                                        <div className="w-5 h-5 rounded-full border border-border bg-card" /> 
                                                    )} 
                                                </div> 
                                                <span className={`flex-1 truncate ${step.status === 'completed' ? 'text-muted-foreground' : step.status === 'in-progress' ? 'text-foreground' : 'text-muted-foreground'}`}> 
                                                    {step.label} 
                                                </span> 
                                                {step.lineCount && step.lineCount > 0 && ( 
                                                    <span className="text-[10px] text-muted-foreground bg-muted px-2 py-0.5 rounded-full"> 
                                                        {step.lineCount} lines 
                                                    </span> 
                                                )} 
                                                {step.status === 'in-progress' && ( 
                                                    <span className="text-[10px] text-primary animate-pulse"> 
                                                        writing... 
                                                    </span> 
                                                )} 
                                            </div> 
                                        ))} 
                                    </div>
                                </div>
                            )}
                        </div>
                    )}
                </div>
            )}

            {/* Generation Error Card */}
            <AnimatePresence>
                {generationError && (
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 20 }}
                        className="sticky bottom-[200px] mx-4 mb-2 z-10"
                    > 
                        <div className="glass-strong glass-border glass-shadow rounded-2xl overflow-hidden"> 
                            <div className="flex items-center justify-between p-3 gap-3"> 
                                <div className="flex items-center gap-2 min-w-0"> 
                                    <div className="shrink-0 w-6 h-6 rounded-md bg-amber-500/15 flex items-center justify-center"> 
                                        <Icons.AlertTriangle size={14} className="text-amber-600 dark:text-amber-300" /> 
                                    </div> 
                                    <span className="text-sm font-medium text-amber-700 dark:text-amber-200 truncate"> 
                                        Generation failed 
                                    </span> 
                                </div> 
 
                                <div className="flex items-center gap-2 shrink-0"> 
                                    {onDismissGenerationError && ( 
                                        <button 
                                            onClick={onDismissGenerationError} 
                                            className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-full micro" 
                                            title="Dismiss" 
                                        > 
                                            <Icons.X size={14} /> 
                                        </button> 
                                    )} 
                                    {onRetryGeneration && ( 
                                        <button 
                                            onClick={onRetryGeneration} 
                                            className="px-4 py-2 text-sm font-medium text-primary-foreground bg-primary hover:bg-primary/90 rounded-full micro flex items-center gap-1.5 disabled:opacity-60 shadow-sm active:scale-[0.98]" 
                                            disabled={isLoading} 
                                            title="Retry generation" 
                                        > 
                                            <Icons.Refresh size={12} /> 
                                            Retry 
                                        </button> 
                                    )} 
                                </div> 
                            </div> 
 
                            <div className="px-3 pb-3 pt-0"> 
                                <p className="text-[11px] text-amber-700/80 dark:text-amber-200/70 font-mono line-clamp-1"> 
                                    {generationError.length > 120 ? generationError.substring(0, 120) + '...' : generationError} 
                                </p> 
                            </div> 
                        </div> 
                    </motion.div> 
                )} 
            </AnimatePresence> 

            {/* Error Notification Card - Compact with expand */}
            <AnimatePresence>
                {pendingError && (
                    <motion.div
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 20 }}
                        className="sticky bottom-[140px] mx-4 mb-2 z-10"
                    > 
                        {/* Compact error bar */} 
                        <div className="glass-strong glass-border glass-shadow rounded-2xl overflow-hidden"> 
                            {/* Main row - always visible */} 
                            <div className="flex items-center justify-between p-3 gap-3"> 
                                <div className="flex items-center gap-2 min-w-0"> 
                                    <div className="shrink-0 w-6 h-6 rounded-md bg-red-500/20 flex items-center justify-center"> 
                                        <Icons.AlertTriangle size={14} className="text-red-400" /> 
                                    </div> 
                                    <span className="text-sm font-medium text-red-300 truncate"> 
                                        Runtime Error 
                                    </span> 
                                </div> 
 
                                <div className="flex items-center gap-2 shrink-0"> 
                                    <button 
                                        onClick={onDismissError} 
                                        className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-full micro" 
                                        title="Dismiss" 
                                    > 
                                        <Icons.X size={14} /> 
                                    </button> 
                                    <button 
                                        onClick={() => onAutoFix && onAutoFix(pendingError)} 
                                        className="px-4 py-2 text-sm font-medium text-primary-foreground bg-primary hover:bg-primary/90 rounded-full micro transition-colors flex items-center gap-1.5 shadow-sm active:scale-[0.98]" 
                                    > 
                                        <Icons.Sparkles size={12} /> 
                                        Auto-fix 
                                    </button> 
                                </div> 
                            </div> 
 
                            {/* Error details - expandable (shown on hover or focus) */} 
                            <div className="px-3 pb-3 pt-0"> 
                                <p className="text-[11px] text-red-400/70 font-mono line-clamp-1"> 
                                    {pendingError.length > 100 ? pendingError.substring(0, 100) + '...' : pendingError} 
                                </p> 
                            </div> 
                        </div> 
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Input Area - Sticky at bottom */}
            <div className="sticky bottom-0 w-full p-4 pb-5 pt-6 mt-auto bg-background border-t border-border">
                {quickPrompts.length > 0 ? (
                    <div className="mb-3 flex flex-wrap gap-2">
                        {quickPrompts.map((prompt) => (
                            <button
                                key={prompt}
                                type="button"
                                onClick={() => handleSend(prompt)}
                                disabled={isLoading}
                                className="h-7 rounded-full border border-border bg-card px-3 text-[11px] text-foreground hover:bg-muted disabled:opacity-50"
                            >
                                {prompt}
                            </button>
                        ))}
                    </div>
                ) : null}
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
                />
            </div>
        </div>
    );
};
