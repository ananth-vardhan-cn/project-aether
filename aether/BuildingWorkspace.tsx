'use client';

import React, { useMemo, useState, useEffect, useCallback, useRef } from 'react';
import dynamic from 'next/dynamic';
import { ChatInterface } from './components/ChatInterface';
import type { ChatInterfaceProps } from './components/chat/chatInterfaceTypes';
import { Icons } from './components/ui/Icons';
import { Project, ViewState, GenerationStep, File, AIModel, AI_MODELS, AIProvider, type ChatAttachment } from './types';
import type { Session, User } from '@supabase/supabase-js';
import { useProjectVersions } from './hooks/useProjectVersions';
import { useCmsCollections } from './hooks/useCmsCollections';
import { useCmsCollectionCrudFlow } from './hooks/useCmsCollectionCrudFlow';
import { type CmsFieldType, useCmsCollectionDetails } from './hooks/useCmsCollectionDetails';
import { useDraftPersistence } from './hooks/useDraftPersistence';
import { useDynamicPageFlow } from './hooks/useDynamicPageFlow';
import { useCmsFieldsFlow } from './hooks/useCmsFieldsFlow';
import { useCmsImagePickerFlow } from './hooks/useCmsImagePickerFlow';
import { useCmsImportFlow } from './hooks/useCmsImportFlow';
import { useCmsInviteActions } from './hooks/useCmsInviteActions';
import { useCmsItemsFlow } from './hooks/useCmsItemsFlow';
import { type CmsInviteRole, useCmsInvites } from './hooks/useCmsInvites';
import { useAutoFixFlow } from './hooks/useAutoFixFlow';
import { useGenerationFlow } from './hooks/useGenerationFlow';
import { usePageCrudFlow } from './hooks/usePageCrudFlow';
import { usePreviewErrorFlow } from './hooks/usePreviewErrorFlow';
import { useProjectPages } from './hooks/useProjectPages';
import { useProjectActions } from './hooks/useProjectActions';
import { usePageTransitions } from './hooks/usePageTransitions';
import { useSeoBindingsFlow } from './hooks/useSeoBindingsFlow';
import { useTemplateAdaptBootstrap } from './hooks/useTemplateAdaptBootstrap';
import { pickCmsItemBySlug, pickPreferredCmsItem, renderCmsDynamicPage } from './lib/cmsRuntime';
import {
    NEW_PAGE_PROMPT_EXAMPLES,
    PAGE_TRANSITION_EASING_OPTIONS,
    PAGE_TRANSITION_TYPE_OPTIONS,
    slugifyItemValue,
} from './lib/app-cms-helpers';
import {
    CMS_FIELD_TYPE_OPTIONS,
    computeFilesSignature,
    createNewProject,
    inferTemplateFileType,
    isNewPagePlaceholderHtml,
    isHtmlFileName,
    listHtmlPageFiles,
    mergeProjectFilesWithPageRows,
    type ProjectPageSnapshot,
} from './lib/app-content-helpers';
import { isAdminEmailClient } from '@/lib/admin-access';
import { summarizeBuildSummary } from '@/lib/build-summary';
import { buildProjectSiteUrlFromBase } from '@/lib/project-sites';
import type { TemplateManifest } from '@/lib/marketplace-types';
import { getPreviewHtml, removeFile, setFileContent } from './lib/siteFiles';
import { fileNameToPageSlug, FREE_PROJECT_PAGE_LIMIT, PROJECT_PAGE_LIMIT, resolveProjectPageLimit, upsertProjectPagesFromFiles } from './lib/projectPagesSync';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { getClientAuthSession } from './lib/clientAuthSession';
import { timeToNextPaint } from './lib/perf';

const ShareModal = dynamic(() => import('./components/ShareModal').then((mod) => mod.ShareModal), { ssr: false });
const PublishPanel = dynamic(() => import('./components/PublishPanel').then((mod) => mod.PublishPanel), { ssr: false });
const BackgroundImageModal = dynamic(() => import('./components/BackgroundImageModal').then((mod) => mod.BackgroundImageModal), { ssr: false });

const EMPTY_NEW_PAGE_PROMPTS: string[] = [];
const CmsImportModal = dynamic(() => import('./components/cms/CmsImportModal').then((mod) => mod.CmsImportModal), { ssr: false });
const ProjectsList = dynamic(() => import('./components/ProjectsList').then((mod) => mod.ProjectsList), { ssr: false });
const HeaderBar = dynamic(() => import('./components/HeaderBar').then((mod) => mod.HeaderBar), { ssr: false });
const PreviewWindow = dynamic(() => import('./components/PreviewWindow').then((mod) => mod.PreviewWindow), {
    ssr: false,
    loading: () => (
        <div className="h-full w-full bg-background border-l border-border flex items-center justify-center">
            <div className="flex items-center gap-3 px-4 py-2 rounded-full border border-border bg-card text-sm text-foreground">
                <span className="border-primary animate-spin h-4 w-4 rounded-full border-2 border-t-transparent" />
                Loading preview...
            </div>
        </div>
    ),
});

type CmsMenuView = 'collections' | 'invite';
type CmsCollectionPanelView = 'items' | 'fields';
type PendingPageGeneration = {
    fileName: string;
    pageSlug: string;
    pageTitle: string;
    createdAt: number;
};
type PendingTemplateAdapt = {
    projectId: string;
    slug: string;
    title: string;
    prompt: string;
    modelId: string;
};

export type PendingPrompt = {
    content: string;
    attachments?: ChatAttachment[];
};

export type BuildingWorkspaceProps = {
    user: User | null;
    session: Session | null;
    authLoading: boolean;
    isAuthenticated: boolean;

    projects: Project[];
    createProject: (project: Partial<Project>) => Promise<Project>;
    updateProject: (id: string, updates: Partial<Project>) => Promise<void>;
    deleteProject: (id: string) => Promise<void>;
    refreshProjects: () => Promise<void>;
    shareProject: (id: string) => Promise<string>;
    unshareProject: (id: string) => Promise<void>;
    pinProject: (id: string) => Promise<void>;
    unpinProject: (id: string) => Promise<void>;

    viewState: ViewState;
    setViewState: React.Dispatch<React.SetStateAction<ViewState>>;
    currentProjectId: string | null;
    setCurrentProjectId: React.Dispatch<React.SetStateAction<string | null>>;

    selectedModel: AIModel;
    setSelectedModel: React.Dispatch<React.SetStateAction<AIModel>>;
    configuredProviders: Record<AIProvider, boolean>;
    isFreePlan: boolean;

    onAuthClick: () => void;

    pendingPrompt: PendingPrompt | null;
    consumePendingPrompt: () => void;
};

export function BuildingWorkspace({
    user,
    session,
    authLoading,
    isAuthenticated,
    projects,
    createProject,
    updateProject,
    deleteProject,
    refreshProjects,
    shareProject,
    unshareProject,
    pinProject,
    unpinProject,
    viewState,
    setViewState,
    currentProjectId,
    setCurrentProjectId,
    selectedModel,
    setSelectedModel,
    configuredProviders,
    isFreePlan,
    onAuthClick,
    pendingPrompt,
    consumePendingPrompt,
}: BuildingWorkspaceProps) {
    const setShowAuthModal = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
        const resolved = typeof next === 'function' ? next(false) : next;
        if (resolved) onAuthClick();
    }, [onAuthClick]);

    // UI state
    const [pendingRemixTemplateSlug, setPendingRemixTemplateSlug] = useState<string | null>(null);
    const [pendingRemixTemplateTitle, setPendingRemixTemplateTitle] = useState('');
    const [pendingTemplateAdapt, setPendingTemplateAdapt] = useState<PendingTemplateAdapt | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [previewMode, setPreviewMode] = useState<'preview' | 'design' | 'code'>('preview');
    const [autoFixCount, setAutoFixCount] = useState(0);
    const [isSidebarHidden, setIsSidebarHidden] = useState(false);
    const [isAutoFixing, setIsAutoFixing] = useState(false);  // Flag to differentiate auto-fix from new builds
    const [generationSteps, setGenerationSteps] = useState<GenerationStep[]>([]);
    const [currentBuildPlan, setCurrentBuildPlan] = useState<string>('');
    const [currentBuildSummary, setCurrentBuildSummary] = useState<string>('');
    const sessionTokenCountRef = useRef<number>(0); // Cumulative tokens for current session
    const [showShareModal, setShowShareModal] = useState(false);
    const [showVersionHistory, setShowVersionHistory] = useState(false);
    const [showProjects, setShowProjects] = useState(false);
    const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() => {
        if (typeof window === 'undefined') return true;
        return window.matchMedia('(min-width: 768px)').matches;
    });
    const [showPagesMenu, setShowPagesMenu] = useState(false);
    const [showCmsMenu, setShowCmsMenu] = useState(false);
    const [showCreatePageInput, setShowCreatePageInput] = useState(false);
    const [showCreateCollectionInput, setShowCreateCollectionInput] = useState(false);
    const [showCreateFieldInput, setShowCreateFieldInput] = useState(false);
    const [showCreateItemInput, setShowCreateItemInput] = useState(false);
    const [editingPageName, setEditingPageName] = useState<string | null>(null);
    const [editingCollectionId, setEditingCollectionId] = useState<string | null>(null);
    const [pendingCollectionId, setPendingCollectionId] = useState<string | null>(null);
    const [newPageName, setNewPageName] = useState('');
    const [pageRenameName, setPageRenameName] = useState('');
    const [newCollectionName, setNewCollectionName] = useState('');
    const [collectionRenameName, setCollectionRenameName] = useState('');
    const [collectionSearchQuery, setCollectionSearchQuery] = useState('');
    const [cmsMenuView, setCmsMenuView] = useState<CmsMenuView>('collections');
    const [newFieldName, setNewFieldName] = useState('');
    const [newFieldType, setNewFieldType] = useState<CmsFieldType>('text');
    const [newItemTitle, setNewItemTitle] = useState('');
    const [inviteEmail, setInviteEmail] = useState('');
    const [inviteRole, setInviteRole] = useState<CmsInviteRole>('editor');
    const [isSendingInvite, setIsSendingInvite] = useState(false);
    const [pendingFieldId, setPendingFieldId] = useState<string | null>(null);
    const [editingFieldId, setEditingFieldId] = useState<string | null>(null);
    const [editingFieldName, setEditingFieldName] = useState('');
    const [editingFieldType, setEditingFieldType] = useState<CmsFieldType>('text');
    const [pendingItemId, setPendingItemId] = useState<string | null>(null);
    const remixBootstrapRef = useRef<string | null>(null);
    const [isReorderingPages, setIsReorderingPages] = useState(false);
    const [isReorderingFields, setIsReorderingFields] = useState(false);
    const [itemDrafts, setItemDrafts] = useState<Record<string, Record<string, unknown>>>({});
    const [savingItemId, setSavingItemId] = useState<string | null>(null);
    const [isSavingSeoBindings, setIsSavingSeoBindings] = useState(false);
    const [isSavingPageTransition, setIsSavingPageTransition] = useState(false);
    const [selectedCollectionId, setSelectedCollectionId] = useState<string | null>(null);
    const [collectionPanelView, setCollectionPanelView] = useState<CmsCollectionPanelView>('items');
    const [selectedDynamicCollectionId, setSelectedDynamicCollectionId] = useState('');
    const [selectedPageName, setSelectedPageName] = useState('index.html');
    const [headerMenuError, setHeaderMenuError] = useState<string | null>(null);
    const [projectPageLimit, setProjectPageLimit] = useState<number>(PROJECT_PAGE_LIMIT);
    const [copiedCmsAdminLink, setCopiedCmsAdminLink] = useState(false);
    const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);
    const [pendingPageGeneration, setPendingPageGeneration] = useState<PendingPageGeneration | null>(null);
    const [showPublishPanel, setShowPublishPanel] = useState(false);
    const [previewingVersion, setPreviewingVersion] = useState<import('./hooks/useProjectVersions').ProjectVersion | null>(null);
    const [pendingError, setPendingError] = useState<string | null>(null);  // Preview runtime error awaiting user action
    const headerMenuRef = useRef<HTMLDivElement | null>(null);
    const isMountedRef = useRef(true);
    const consumedPendingPromptKeyRef = useRef<string | null>(null);
    const cmsDataEnabled = Boolean(currentProjectId) && showCmsMenu;

    useEffect(() => {
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    useEffect(() => {
        const handler = () => {
            void refreshProjects();
        };
        window.addEventListener('aether:projects:refresh', handler);
        return () => window.removeEventListener('aether:projects:refresh', handler);
    }, [refreshProjects]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        const media = window.matchMedia('(min-width: 768px)');
        const handleChange = () => setIsDesktopViewport(media.matches);
        handleChange();
        if (typeof media.addEventListener === 'function') {
            media.addEventListener('change', handleChange);
            return () => media.removeEventListener('change', handleChange);
        }
        media.addListener(handleChange);
        return () => media.removeListener(handleChange);
    }, []);

    const {
        collections: cmsCollections,
        loading: cmsLoading,
        refreshCollections: refreshCmsCollections,
        createCollection: createCmsCollection,
        updateCollection: updateCmsCollection,
        deleteCollection: deleteCmsCollection,
    } = useCmsCollections(currentProjectId, cmsDataEnabled);
    const selectedCollection = useMemo(
        () => cmsCollections.find((collection) => collection.id === selectedCollectionId) || null,
        [cmsCollections, selectedCollectionId]
    );
    const filteredCmsCollections = useMemo(() => {
        const query = String(collectionSearchQuery || '').trim().toLowerCase();
        if (!query) return cmsCollections;
        return cmsCollections.filter((collection) => (
            collection.name.toLowerCase().includes(query)
            || collection.slug.toLowerCase().includes(query)
        ));
    }, [cmsCollections, collectionSearchQuery]);
    const cmsAdminLink = useMemo(() => {
        if (!currentProjectId || typeof window === 'undefined') return '';
        return `${window.location.origin}/studio?project=${currentProjectId}&cms=1`;
    }, [currentProjectId]);
    const cmsOwnerLabel = useMemo(
        () => user?.email?.split('@')[0] || 'Owner',
        [user?.email]
    );
    const canAdminUploadContent = useMemo(
        () => isAdminEmailClient(user?.email),
        [user?.email]
    );
    const {
        fields: cmsFields,
        items: cmsItems,
        loading: cmsDetailsLoading,
        refresh: refreshCmsCollectionDetails,
        createField: createCmsField,
        updateField: updateCmsField,
        createItem: createCmsItem,
        deleteField: deleteCmsField,
        deleteItem: deleteCmsItem,
        reorderFields: reorderCmsFields,
        updateItemPublish: updateCmsItemPublish,
        updateItemData: updateCmsItemData,
    } = useCmsCollectionDetails(selectedCollectionId, cmsDataEnabled);
    const {
        pages: projectPages,
        loading: projectPagesLoading,
        refreshPages: refreshProjectPages,
        updatePageSeoBindings,
        updatePageTransition,
        reorderPages,
        getPageBySlug,
    } = useProjectPages(currentProjectId);
    const {
        invites: cmsInvites,
        loading: cmsInvitesLoading,
        createInvite: createCmsInvite,
        revokeInvite: revokeCmsInvite,
        deleteInvite: deleteCmsInvite,
    } = useCmsInvites(currentProjectId, cmsDataEnabled);
    const normalizedUserEmail = useMemo(
        () => String(user?.email || '').trim().toLowerCase(),
        [user?.email]
    );
    const currentProjectOwnerId = useMemo(() => {
        const project = projects.find((entry) => entry.id === currentProjectId);
        return project?.userId || null;
    }, [currentProjectId, projects]);
    const pageLimitProfileUserId = useMemo(
        () => String(currentProjectOwnerId || user?.id || '').trim() || null,
        [currentProjectOwnerId, user?.id]
    );
    useEffect(() => {
        if (!isSupabaseConfigured) {
            setProjectPageLimit(PROJECT_PAGE_LIMIT);
            return;
        }
        if (!pageLimitProfileUserId) {
            setProjectPageLimit(PROJECT_PAGE_LIMIT);
            return;
        }

        let cancelled = false;
        const loadProjectPageLimit = async () => {
            try {
                const { data, error } = await supabase
                    .from('profiles')
                    .select('subscription_tier,subscription_status')
                    .eq('id', pageLimitProfileUserId)
                    .maybeSingle();
                if (error) throw error;

                const record = (data || {}) as Record<string, unknown>;
                const nextLimit = resolveProjectPageLimit(
                    record['subscription_tier'],
                    record['subscription_status']
                );
                if (!cancelled) setProjectPageLimit(nextLimit);
            } catch {
                if (!cancelled) setProjectPageLimit(FREE_PROJECT_PAGE_LIMIT);
            }
        };

        void loadProjectPageLimit();
        return () => {
            cancelled = true;
        };
    }, [pageLimitProfileUserId]);
    const cmsAccessRole = useMemo<'owner' | CmsInviteRole | null>(() => {
        if (!currentProjectId || !user?.id) return null;
        if (currentProjectOwnerId && currentProjectOwnerId === user.id) return 'owner';
        const acceptedInvite = cmsInvites.find((invite) => (
            String(invite.status || '').toLowerCase() === 'accepted'
            && String(invite.email || '').trim().toLowerCase() === normalizedUserEmail
        ));
        return acceptedInvite?.role || null;
    }, [cmsInvites, currentProjectId, currentProjectOwnerId, normalizedUserEmail, user?.id]);
    const canEditCms = cmsAccessRole === 'owner' || cmsAccessRole === 'editor';
    const canManageCmsInvites = cmsAccessRole === 'owner';
    const {
        canPreviewCmsImport,
        cmsImportCollectionName,
        cmsImportData,
        cmsImportError,
        cmsImportExistingCollectionId,
        cmsImportFirstRowHeader,
        cmsImportLink,
        cmsImportPreview,
        cmsImportPreviewRows,
        cmsImportPreviewSource,
        cmsImportSource,
        cmsImportStep,
        cmsImportTarget,
        handleCloseCmsImportModal,
        handleConfirmCmsImport,
        handleOpenCmsImportModal,
        handlePreviewCmsImport,
        isCmsImportFetching,
        isCmsImporting,
        setCmsImportCollectionName,
        setCmsImportData,
        setCmsImportError,
        setCmsImportExistingCollectionId,
        setCmsImportFirstRowHeader,
        setCmsImportLink,
        setCmsImportPreview,
        setCmsImportPreviewSource,
        setCmsImportSource,
        setCmsImportStep,
        setCmsImportTarget,
        setIsCmsImportFetching,
        setIsCmsImporting,
        setShowCmsImportModal,
        showCmsImportModal,
    } = useCmsImportFlow({
        canEditCms,
        cmsCollections,
        createCmsCollection,
        currentProjectId,
        refreshCmsCollectionDetails,
        refreshCmsCollections,
        selectedCollectionId,
        setCollectionPanelView,
        setCollectionSearchQuery,
        setHeaderMenuError,
        setSelectedCollectionId,
    });

    // Version history
    const { versions, loading: versionsLoading, fetchVersions, saveVersion } = useProjectVersions();

    // Check URL for shared project on mount
    useEffect(() => {
        const urlParams = new URLSearchParams(window.location.search);
        const projectId = String(urlParams.get('project') || '').trim();
        const initialPage = String(urlParams.get('page') || '').trim();
        if (initialPage) {
            setSelectedPageName(initialPage);
        }
        if (projectId) {
            setCurrentProjectId(projectId);
            setViewState(ViewState.BUILDING);

            const autoRemix = String(urlParams.get('autoRemix') || '').trim() === '1';
            const remixPrompt = String(urlParams.get('remixPrompt') || '').trim();
            if (autoRemix && remixPrompt) {
                setPendingTemplateAdapt({
                    projectId,
                    slug: String(urlParams.get('remixTemplate') || '').trim(),
                    title: String(urlParams.get('remixTitle') || '').trim(),
                    prompt: remixPrompt,
                    modelId: String(urlParams.get('remixModel') || '').trim(),
                });
            }
        } else {
            const remixTemplateSlug = String(urlParams.get('remixTemplate') || '').trim();
            if (remixTemplateSlug) {
                setPendingRemixTemplateSlug(remixTemplateSlug);
                setPendingRemixTemplateTitle(String(urlParams.get('remixTitle') || '').trim());
                setViewState(ViewState.BUILDING);
            }
        }
        if (urlParams.get('cms') === '1') {
            setShowCmsMenu(true);
        }
    }, [
        setCurrentProjectId,
        setPendingRemixTemplateSlug,
        setPendingRemixTemplateTitle,
        setPendingTemplateAdapt,
        setSelectedPageName,
        setShowCmsMenu,
        setViewState,
    ]);

    useEffect(() => {
        if (!user?.id || !isSupabaseConfigured) return;
        const urlParams = new URLSearchParams(window.location.search);
        const inviteToken = String(urlParams.get('cmsInvite') || '').trim();
        if (!inviteToken) return;

        let cancelled = false;
        const acceptInvite = async () => {
            try {
                const { accessToken } = await getClientAuthSession();
                if (!accessToken) return;

                const response = await fetch('/api/cms/invites/accept', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        Authorization: `Bearer ${accessToken}`,
                    },
                    body: JSON.stringify({ token: inviteToken }),
                });
                const payload = (await response.json().catch(() => ({}))) as {
                    error?: string;
                    projectId?: string;
                };
                if (!response.ok) {
                    throw new Error(payload.error || 'Failed to accept CMS invite.');
                }
                if (cancelled) return;

                await refreshProjects();
                const targetProjectId = String(payload.projectId || urlParams.get('project') || '').trim();
                if (targetProjectId) {
                    setCurrentProjectId(targetProjectId);
                    setViewState(ViewState.BUILDING);
                }

                const cleaned = new URL(window.location.href);
                cleaned.searchParams.delete('cmsInvite');
                window.history.replaceState({}, '', cleaned.toString());
                setHeaderMenuError('CMS invite accepted.');
            } catch (err: unknown) {
                if (cancelled) return;
                const message = err instanceof Error ? err.message : 'Failed to accept CMS invite.';
                setHeaderMenuError(message);
            }
        };

        void acceptInvite();
        return () => {
            cancelled = true;
        };
    }, [
        refreshProjects,
        session?.access_token,
        setCurrentProjectId,
        setHeaderMenuError,
        setViewState,
        user?.id,
    ]);

    useEffect(() => {
        if (!pendingRemixTemplateSlug) return;
        if (authLoading) return;
        const remixKey = `${pendingRemixTemplateSlug}|${session?.access_token ? 'auth' : 'anon'}`;
        if (remixBootstrapRef.current === remixKey) return;
        remixBootstrapRef.current = remixKey;

        let cancelled = false;
        const controller = new AbortController();
        const slug = pendingRemixTemplateSlug;
        const templateTitle = pendingRemixTemplateTitle;

        const run = async () => {
            try {
                setHeaderMenuError(null);
                const authHeaders = session?.access_token
                    ? { Authorization: `Bearer ${session.access_token}` }
                    : undefined;

                const manifestResponse = await fetch(`/api/marketplace/${encodeURIComponent(slug)}/manifest`, {
                    headers: authHeaders,
                    cache: 'no-store',
                    signal: controller.signal,
                });
                const manifestPayload = (await manifestResponse.json().catch(() => null)) as
                    | null
                    | TemplateManifest
                    | { error?: string };
                if (!manifestResponse.ok || !manifestPayload || !('files' in manifestPayload)) {
                    const errorMessage = (manifestPayload && 'error' in manifestPayload && manifestPayload.error)
                        ? manifestPayload.error
                        : 'Failed to load template for remix.';
                    throw new Error(errorMessage);
                }
                const manifest = manifestPayload as TemplateManifest;

                const textFiles = (manifest.files || []).filter((entry) => (
                    entry.type === 'text' && String(entry.path || '').trim().length > 0
                ));
                const fetchedFiles = await Promise.all(textFiles.map(async (entry) => {
                    const fileResponse = await fetch(
                        `/api/marketplace/${encodeURIComponent(slug)}/file?path=${encodeURIComponent(entry.path)}`,
                        {
                            headers: authHeaders,
                            cache: 'no-store',
                            signal: controller.signal,
                        }
                    );
                    if (!fileResponse.ok) return null;
                    const payload = (await fileResponse.json().catch(() => null)) as null | {
                        content?: string;
                        binary?: boolean;
                    };
                    if (!payload || payload.binary || typeof payload.content !== 'string') return null;
                    return {
                        name: entry.path,
                        content: payload.content,
                        type: inferTemplateFileType(entry.path),
                    } satisfies File;
                }));
                const nextFiles = fetchedFiles.filter((entry): entry is File => Boolean(entry));
                if (!nextFiles.length) {
                    throw new Error('Template files are unavailable for remix.');
                }

                let previewCode = '';
                const previewResponse = await fetch(`/api/marketplace/${encodeURIComponent(slug)}/preview`, {
                    cache: 'no-store',
                    signal: controller.signal,
                });
                if (previewResponse.ok) {
                    previewCode = await previewResponse.text();
                }
                if (!previewCode.trim()) {
                    const preferred = manifest.entryPath
                        ? nextFiles.find((file) => file.name === manifest.entryPath)
                        : null;
                    const fallbackHtml = preferred || nextFiles.find((file) => isHtmlFileName(file.name));
                    previewCode = fallbackHtml?.content || '';
                }

                // Keep Studio preview/render consistent with marketplace preview by
                // seeding the entry HTML with the resolved preview document (with base href).
                if (previewCode.trim()) {
                    const entryName = String(
                        manifest.entryPath
                        || nextFiles.find((file) => isHtmlFileName(file.name))?.name
                        || ''
                    ).trim();
                    if (entryName) {
                        const entryIndex = nextFiles.findIndex((file) => file.name === entryName);
                        if (entryIndex >= 0) {
                            nextFiles[entryIndex] = {
                                ...nextFiles[entryIndex],
                                content: previewCode,
                                type: 'html',
                            };
                        } else {
                            nextFiles.unshift({
                                name: entryName,
                                content: previewCode,
                                type: 'html',
                            });
                        }
                    }
                }

                const projectName = String(templateTitle || '').trim() || 'Remixed Template';
                const created = await createProject({
                    ...createNewProject(),
                    name: projectName,
                    files: nextFiles,
                    previewCode,
                    messages: [],
                });
                if (cancelled) return;

                setCurrentProjectId(created.id);
                setViewState(ViewState.BUILDING);
                setAutoFixCount(0);
                setPendingRemixTemplateSlug(null);
                setPendingRemixTemplateTitle('');
                void upsertProjectPagesFromFiles(created.id, nextFiles);

                const cleanedUrl = new URL(window.location.href);
                cleanedUrl.searchParams.delete('remixTemplate');
                cleanedUrl.searchParams.delete('remixTitle');
                cleanedUrl.searchParams.delete('remixPrompt');
                cleanedUrl.searchParams.delete('remixModel');
                cleanedUrl.searchParams.set('project', created.id);
                window.history.replaceState({}, '', cleanedUrl.toString());
            } catch (err: unknown) {
                if (cancelled || controller.signal.aborted) return;
                const message = err instanceof Error ? err.message : 'Failed to remix template.';
                setHeaderMenuError(message);
                setPendingRemixTemplateSlug(null);
                setPendingRemixTemplateTitle('');
                remixBootstrapRef.current = null;

                const cleanedUrl = new URL(window.location.href);
                cleanedUrl.searchParams.delete('remixTemplate');
                cleanedUrl.searchParams.delete('remixTitle');
                cleanedUrl.searchParams.delete('remixPrompt');
                cleanedUrl.searchParams.delete('remixModel');
                window.history.replaceState({}, '', cleanedUrl.toString());
            }
        };

        void run();
        return () => {
            cancelled = true;
            controller.abort();
        };
    }, [
        authLoading,
        createProject,
        pendingRemixTemplateSlug,
        pendingRemixTemplateTitle,
        session?.access_token,
        setCurrentProjectId,
        setViewState,
    ]);

    // Emit view state changes for main navbar visibility
    useEffect(() => {
        const emitViewState = () => {
            window.dispatchEvent(new CustomEvent('studio:viewStateChange', {
                detail: { viewState }
            }));
        };
        
        // Emit on state change
        emitViewState();
        
        // Listen for requests from header
        const handleRequest = () => emitViewState();
        window.addEventListener('studio:requestViewState', handleRequest);
        
        return () => {
            window.removeEventListener('studio:requestViewState', handleRequest);
        };
    }, [viewState]);

    const currentProject = useMemo(() => {
        const found = projects.find((p) => p.id === currentProjectId);
        if (!found) return undefined;
        const pageSnapshots: ProjectPageSnapshot[] = projectPages.map((page) => ({
            pageSlug: page.pageSlug,
            code: page.code || '',
            sortOrder: Number.isFinite(page.sortOrder) ? page.sortOrder : 0,
            updatedAt: page.updatedAt || '',
        }));
        const mergedFiles = mergeProjectFilesWithPageRows(found.files || [], pageSnapshots);
        return {
            ...found,
            files: mergedFiles,
        } satisfies Project;
    }, [currentProjectId, projectPages, projects]);

    const currentProjectSignature = useMemo(() => {
        if (!currentProject) return '';
        return computeFilesSignature(removeFile(currentProject.files || [], 'snippets.json'));
    }, [currentProject]);
    const currentProjectSiteUrl = useMemo(() => {
        if (!currentProject?.siteSlug) return null;
        const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
        if (!baseUrl) return null;
        return buildProjectSiteUrlFromBase(baseUrl, {
            slug: currentProject.siteSlug,
            privateAccessToken:
                currentProject.siteAccessMode === 'private'
                    ? currentProject.sitePrivateAccessToken || null
                    : null,
        });
    }, [
        currentProject?.siteAccessMode,
        currentProject?.sitePrivateAccessToken,
        currentProject?.siteSlug,
    ]);
    const publishBuildSummary = useMemo(() => {
        if (currentBuildSummary.trim()) return summarizeBuildSummary(currentBuildSummary);
        const messages = currentProject?.messages || [];
        for (let index = messages.length - 1; index >= 0; index -= 1) {
            const summary = summarizeBuildSummary(String(messages[index]?.buildSummary || ''));
            if (summary) return summary;
        }
        return '';
    }, [currentBuildSummary, currentProject?.messages]);
    const latestPublishPrompt = useMemo(() => {
        const messages = currentProject?.messages || [];
        for (let index = messages.length - 1; index >= 0; index -= 1) {
            const message = messages[index];
            if (String(message?.role || '').toLowerCase() !== 'user') continue;
            const content = String(message?.content || '').trim();
            if (content) return content;
        }
        return '';
    }, [currentProject?.messages]);
    const currentProjectMessages = useMemo(() => currentProject?.messages || [], [currentProject?.messages]);
    const currentProjectFiles = useMemo(() => currentProject?.files || [], [currentProject?.files]);

    const [savedFiles, setSavedFiles] = useState<File[]>([]);
    const [savedPreviewCode, setSavedPreviewCode] = useState<string>('');
    const [savedSignature, setSavedSignature] = useState<string>('');
    const [draftFiles, setDraftFiles] = useState<File[]>([]);
    const [draftPreviewCode, setDraftPreviewCode] = useState<string>('');
    const [draftSignature, setDraftSignature] = useState<string>('');
    const [historyResetKey, setHistoryResetKey] = useState<number>(0);
    const [isSavingDraft, setIsSavingDraft] = useState(false);
    const visibleFiles = previewingVersion?.files || draftFiles;
    const htmlPageFiles = useMemo(() => listHtmlPageFiles(visibleFiles || []), [visibleFiles]);
    const currentPageLabel = useMemo(() => fileNameToPageSlug(selectedPageName || 'index.html'), [selectedPageName]);
    const selectedPageSlug = useMemo(() => fileNameToPageSlug(selectedPageName || 'index.html'), [selectedPageName]);
    const selectedProjectPage = useMemo(() => getPageBySlug(selectedPageSlug), [getPageBySlug, selectedPageSlug]);
    const dynamicSeoCollectionId = selectedProjectPage?.isDynamicPage ? selectedProjectPage.cmsCollectionId : null;
    const { fields: dynamicSeoFields, items: dynamicSeoItems } = useCmsCollectionDetails(dynamicSeoCollectionId, cmsDataEnabled);
    const seoFieldOptions = useMemo(
        () => dynamicSeoFields.map((field) => ({ value: field.slug, label: `${field.name} (${field.slug})` })),
        [dynamicSeoFields]
    );
    const dynamicItemSlugOptions = useMemo(() => {
        const seen = new Set<string>();
        return dynamicSeoItems
            .map((item) => {
                const slug = slugifyItemValue(String(item.data?.slug || ''));
                if (!slug || seen.has(slug)) return null;
                seen.add(slug);
                const title = String(item.data?.title || '').trim();
                const status = item.isPublished ? 'Published' : 'Draft';
                return {
                    value: slug,
                    label: title ? `${slug} (${title}, ${status})` : `${slug} (${status})`,
                };
            })
            .filter((option): option is { value: string; label: string } => Boolean(option));
    }, [dynamicSeoItems]);
    const dynamicPreviewItem = useMemo(() => {
        if (!selectedProjectPage?.isDynamicPage) return null;
        const preferredItemSlug = String(selectedProjectPage.cmsItemSlug || selectedProjectPage.pageSlug || '').trim();
        return pickCmsItemBySlug(dynamicSeoItems, preferredItemSlug, {
            allowDraftFallback: true,
            publishedOnly: false,
        }) || pickPreferredCmsItem(dynamicSeoItems);
    }, [dynamicSeoItems, selectedProjectPage?.cmsItemSlug, selectedProjectPage?.isDynamicPage, selectedProjectPage?.pageSlug]);
    const selectedPageTemplateHtml = useMemo(() => {
        const fromDraft = (visibleFiles || []).find((file) => file.name === selectedPageName)?.content;
        if (fromDraft) return fromDraft;
        if (selectedProjectPage?.code) return selectedProjectPage.code;
        return '';
    }, [selectedPageName, selectedProjectPage?.code, visibleFiles]);
    const homePageTemplateHtml = useMemo(() => {
        const fromDraft = (visibleFiles || []).find((file) => file.name.toLowerCase() === 'index.html')?.content;
        if (fromDraft?.trim()) return fromDraft;
        const fromPages = getPageBySlug('home')?.code || '';
        if (fromPages.trim()) return fromPages;
        const fallbackPreview = draftPreviewCode || currentProject?.previewCode || '';
        return fallbackPreview;
    }, [currentProject?.previewCode, draftPreviewCode, getPageBySlug, visibleFiles]);
    const shouldFallbackToHomePreview = useMemo(() => {
        if (previewingVersion) return false;
        if (!pendingPageGeneration) return false;
        if (selectedPageName !== pendingPageGeneration.fileName) return false;
        if (!isNewPagePlaceholderHtml(selectedPageTemplateHtml)) return false;
        return Boolean(homePageTemplateHtml.trim());
    }, [
        homePageTemplateHtml,
        pendingPageGeneration,
        previewingVersion,
        selectedPageName,
        selectedPageTemplateHtml,
    ]);
    const runtimePageHtml = useMemo(() => {
        if (previewingVersion) return null;
        if (shouldFallbackToHomePreview) return homePageTemplateHtml;
        if (!selectedProjectPage?.isDynamicPage) return null;
        if (!dynamicPreviewItem?.data) return null;
        return renderCmsDynamicPage({
            templateHtml: selectedPageTemplateHtml,
            itemData: dynamicPreviewItem.data,
            bindings: {
                titleField: selectedProjectPage.seoCmsTitleField,
                descriptionField: selectedProjectPage.seoCmsDescriptionField,
                keywordsField: selectedProjectPage.seoCmsKeywordsField,
                imageField: selectedProjectPage.seoCmsImageField,
            },
        });
    }, [
        dynamicPreviewItem,
        homePageTemplateHtml,
        previewingVersion,
        selectedPageTemplateHtml,
        selectedProjectPage?.isDynamicPage,
        selectedProjectPage?.seoCmsDescriptionField,
        selectedProjectPage?.seoCmsImageField,
        selectedProjectPage?.seoCmsKeywordsField,
        selectedProjectPage?.seoCmsTitleField,
        shouldFallbackToHomePreview,
    ]);
    const {
        clearPageTransitionDrafts,
        handlePageTransitionDraftChange,
        handleResetPageTransition,
        handleSavePageTransition,
        pageTransitionsByFileName,
        selectedPageTransitionDraft,
    } = usePageTransitions({
        projectPages,
        selectedPageSlug,
        getPageBySlug,
        updatePageTransition,
        setHeaderMenuError,
        setIsSavingPageTransition,
    });
    const pendingPageInputPlaceholder = useMemo(() => {
        if (!pendingPageGeneration) return undefined;
        return `What do you want on "${pendingPageGeneration.pageTitle}"? (Try: features, products, pricing, about, FAQ)`;
    }, [pendingPageGeneration]);
    const pendingPageQuickPrompts = useMemo(() => (
        pendingPageGeneration ? NEW_PAGE_PROMPT_EXAMPLES : EMPTY_NEW_PAGE_PROMPTS
    ), [pendingPageGeneration]);

    const isDirty = draftSignature !== savedSignature;
    const [showUnsavedExitToast, setShowUnsavedExitToast] = useState(false);
    const [isUnsavedExitToastSaving, setIsUnsavedExitToastSaving] = useState(false);
    const [unsavedExitToastError, setUnsavedExitToastError] = useState<string | null>(null);

    const performExitToHome = () => {
        setCurrentProjectId(null);
        setViewState(ViewState.LANDING);
        setPreviewingVersion(null);
        setShowVersionHistory(false);
        setShowPagesMenu(false);
        setShowCmsMenu(false);
        setShowCreatePageInput(false);
        setShowCreateCollectionInput(false);
        setShowCreateFieldInput(false);
        setShowCreateItemInput(false);
        setEditingPageName(null);
        setEditingCollectionId(null);
        setItemDrafts({});
        setSavingItemId(null);
        setIsSavingSeoBindings(false);
        setIsSavingPageTransition(false);
        setSelectedCollectionId(null);
        setCollectionSearchQuery('');
        setCmsMenuView('collections');
        setShowCmsImportModal(false);
    };

    const handleAttemptExitToHome = () => {
        if (previewingVersion) {
            performExitToHome();
            return;
        }
        if (!isDirty) {
            performExitToHome();
            return;
        }
        setUnsavedExitToastError(null);
        setShowUnsavedExitToast(true);
    };

    useEffect(() => {
        if (!showUnsavedExitToast) return;
        if (!currentProjectId) {
            setShowUnsavedExitToast(false);
            return;
        }
        if (!isDirty) {
            setShowUnsavedExitToast(false);
        }
    }, [currentProjectId, isDirty, showUnsavedExitToast]);

    useEffect(() => {
        if (!currentProjectId) return;
        if (previewingVersion) return;
        if (!isDirty) return;

        const handler = (event: BeforeUnloadEvent) => {
            event.preventDefault();
            event.returnValue = '';
        };

        window.addEventListener('beforeunload', handler);
        return () => window.removeEventListener('beforeunload', handler);
    }, [currentProjectId, isDirty, previewingVersion]);

    useEffect(() => {
        if (!currentProjectId) {
            setShowPagesMenu(false);
            setShowCmsMenu(false);
            setShowCreatePageInput(false);
            setShowCreateCollectionInput(false);
            setShowCreateFieldInput(false);
            setShowCreateItemInput(false);
            setEditingPageName(null);
            setEditingCollectionId(null);
            setPendingCollectionId(null);
            setNewPageName('');
            setPageRenameName('');
            setNewCollectionName('');
            setCollectionRenameName('');
            setCollectionSearchQuery('');
            setCmsMenuView('collections');
            setNewFieldName('');
            setNewItemTitle('');
            setInviteEmail('');
            setInviteRole('editor');
            setIsSendingInvite(false);
            setPendingFieldId(null);
            setEditingFieldId(null);
            setEditingFieldName('');
            setEditingFieldType('text');
            setPendingItemId(null);
            setIsReorderingPages(false);
            setIsReorderingFields(false);
            setItemDrafts({});
            setSavingItemId(null);
            setIsSavingSeoBindings(false);
            setIsSavingPageTransition(false);
            clearPageTransitionDrafts();
            setSelectedCollectionId(null);
            setSelectedDynamicCollectionId('');
            setSelectedPageName('index.html');
            setHeaderMenuError(null);
            setShowCmsImportModal(false);
            setCmsImportSource('google_sheets');
            setCmsImportLink('');
            setCmsImportData('');
            setCmsImportFirstRowHeader(true);
            setCmsImportTarget('new_collection');
            setCmsImportCollectionName('');
            setCmsImportExistingCollectionId('');
            setCmsImportError(null);
            setCmsImportStep('form');
            setCmsImportPreview(null);
            setCmsImportPreviewSource(null);
            setIsCmsImporting(false);
            setIsCmsImportFetching(false);
            setCopiedCmsAdminLink(false);
            setCopiedInviteId(null);
            setPendingPageGeneration(null);
        }
    }, [
        clearPageTransitionDrafts,
        currentProjectId,
        setCmsImportCollectionName,
        setCmsImportData,
        setCmsImportError,
        setCmsImportExistingCollectionId,
        setCmsImportFirstRowHeader,
        setCmsImportLink,
        setCmsImportPreview,
        setCmsImportPreviewSource,
        setCmsImportSource,
        setCmsImportStep,
        setCmsImportTarget,
        setIsCmsImportFetching,
        setIsCmsImporting,
        setShowCmsImportModal,
    ]);

    useEffect(() => {
        setPendingPageGeneration(null);
    }, [currentProjectId]);

    useEffect(() => {
        if (htmlPageFiles.length === 0) {
            setSelectedPageName('index.html');
            return;
        }
        if (!htmlPageFiles.includes(selectedPageName)) {
            setSelectedPageName(htmlPageFiles[0]);
        }
    }, [htmlPageFiles, selectedPageName]);

    useEffect(() => {
        if (!showPagesMenu && !showCmsMenu) return;
        const handleWindowPointerDown = (event: MouseEvent) => {
            if (headerMenuRef.current?.contains(event.target as Node)) return;
            setShowPagesMenu(false);
            setShowCmsMenu(false);
            setShowCreatePageInput(false);
            setShowCreateCollectionInput(false);
            setShowCreateFieldInput(false);
            setShowCreateItemInput(false);
            setEditingPageName(null);
            setEditingCollectionId(null);
            setPendingCollectionId(null);
            setPageRenameName('');
            setCollectionRenameName('');
            setCollectionSearchQuery('');
            setCmsMenuView('collections');
            setInviteEmail('');
            setEditingFieldId(null);
            setEditingFieldName('');
            setEditingFieldType('text');
            setItemDrafts({});
            setSelectedCollectionId(null);
            setIsSavingSeoBindings(false);
            setIsSavingPageTransition(false);
            setCopiedCmsAdminLink(false);
            setCopiedInviteId(null);
            setShowCmsImportModal(false);
            setCmsImportStep('form');
            setCmsImportPreview(null);
            setCmsImportPreviewSource(null);
            setIsCmsImporting(false);
            setIsCmsImportFetching(false);
            setHeaderMenuError(null);
        };
        window.addEventListener('mousedown', handleWindowPointerDown);
        return () => window.removeEventListener('mousedown', handleWindowPointerDown);
    }, [
        setCmsImportPreview,
        setCmsImportPreviewSource,
        setCmsImportStep,
        setIsCmsImportFetching,
        setIsCmsImporting,
        setShowCmsImportModal,
        showCmsMenu,
        showPagesMenu,
    ]);

    useEffect(() => {
        if (!showPagesMenu || !currentProjectId) return;
        void refreshProjectPages();
    }, [currentProjectId, refreshProjectPages, showPagesMenu]);

    useEffect(() => {
        if (!cmsCollections.length) {
            setSelectedDynamicCollectionId('');
            if (selectedCollectionId) {
                setSelectedCollectionId(null);
            }
            if (cmsImportExistingCollectionId) setCmsImportExistingCollectionId('');
            return;
        }
        if (!selectedDynamicCollectionId || !cmsCollections.some((item) => item.id === selectedDynamicCollectionId)) {
            setSelectedDynamicCollectionId(cmsCollections[0].id);
        }
        if (selectedCollectionId && !cmsCollections.some((item) => item.id === selectedCollectionId)) {
            setSelectedCollectionId(null);
        }
        if (!cmsImportExistingCollectionId || !cmsCollections.some((item) => item.id === cmsImportExistingCollectionId)) {
            setCmsImportExistingCollectionId(cmsCollections[0].id);
        }
    }, [cmsCollections, cmsImportExistingCollectionId, selectedCollectionId, selectedDynamicCollectionId, setCmsImportExistingCollectionId]);

    useEffect(() => {
        setItemDrafts({});
        setSavingItemId(null);
        setEditingFieldId(null);
        setEditingFieldName('');
        setEditingFieldType('text');
    }, [selectedCollectionId]);

    useEffect(() => {
        if (!selectedCollectionId) {
            setCollectionPanelView('items');
        }
    }, [selectedCollectionId]);

    const lastSyncedProjectIdRef = useRef<string | null>(null);
    useEffect(() => {
        if (previewingVersion) return;
        if (!currentProjectId || !currentProject) {
            lastSyncedProjectIdRef.current = null;
            setSavedFiles([]);
            setSavedPreviewCode('');
            setSavedSignature('');
            setDraftFiles([]);
            setDraftPreviewCode('');
            setDraftSignature('');
            setHistoryResetKey((prev) => prev + 1);
            return;
        }

        const shouldSync = lastSyncedProjectIdRef.current !== currentProjectId || !isDirty;
        if (!shouldSync) return;

        lastSyncedProjectIdRef.current = currentProjectId;
        const nextSavedFiles = removeFile(currentProject.files || [], 'snippets.json');
        const nextSavedPreview = currentProject.previewCode || '';
        const nextSignature = currentProjectSignature || computeFilesSignature(nextSavedFiles);

        setSavedFiles(nextSavedFiles);
        setSavedPreviewCode(nextSavedPreview);
        setSavedSignature(nextSignature);
        setDraftFiles(nextSavedFiles);
        setDraftPreviewCode(nextSavedPreview);
        setDraftSignature(nextSignature);
        setHistoryResetKey((prev) => prev + 1);
    }, [currentProject, currentProjectId, currentProjectSignature, isDirty, previewingVersion]);

    const {
        handleDeleteProject,
        handleNewProject,
        handlePinProject,
        handleSelectProject,
    } = useProjectActions({
        createProject,
        currentProjectId,
        deleteProject,
        pinProject,
        projects,
        setAutoFixCount,
        setCurrentProjectId,
        setPreviewMode,
        setViewState,
        unpinProject,
    });

    const {
        handleCancelDraft,
        handleFilesChange,
        handleSaveDraft,
        persistProjectFiles,
    } = useDraftPersistence({
        currentProject,
        currentProjectId,
        draftFiles,
        isSavingDraft,
        previewingVersion: Boolean(previewingVersion),
        savedFiles,
        savedPreviewCode,
        savedSignature,
        setDraftFiles,
        setDraftPreviewCode,
        setDraftSignature,
        setHistoryResetKey,
        setIsSavingDraft,
        setSavedFiles,
        setSavedPreviewCode,
        setSavedSignature,
        updateProject,
    });

    const {
        handleCreatePage,
        handleDeletePage,
        handleMovePage,
        handleConfirmRenamePage,
        handleStartRenamePage,
    } = usePageCrudFlow({
        currentProject,
        currentProjectId,
        editingPageName,
        getPageBySlug,
        htmlPageFiles,
        isPreviewingVersion: Boolean(previewingVersion),
        newPageName,
        pageRenameName,
        persistProjectFiles,
        projectPageLimit,
        refreshProjectPages,
        reorderPages,
        selectedPageName,
        setEditingPageName,
        setHeaderMenuError,
        setIsReorderingPages,
        setNewPageName,
        setPageRenameName,
        setPendingPageGeneration,
        setSelectedPageName,
        setShowCreatePageInput,
        updateProject,
        visibleFiles: visibleFiles || [],
    });

    const ensureCmsEditorAccess = useCallback(() => {
        if (canEditCms) return true;
        setHeaderMenuError('Editor access is required for this CMS action.');
        return false;
    }, [canEditCms]);

    const ensureCmsOwnerAccess = useCallback(() => {
        if (canManageCmsInvites) return true;
        setHeaderMenuError('Only the project owner can manage invites.');
        return false;
    }, [canManageCmsInvites]);

    const { handleCreateDynamicPage } = useDynamicPageFlow({
        cmsCollections,
        currentProject,
        currentProjectId,
        ensureCmsEditorAccess,
        htmlPageFiles,
        isPreviewingVersion: Boolean(previewingVersion),
        persistProjectFiles,
        projectPageLimit,
        refreshProjectPages,
        selectedDynamicCollectionId,
        setFileContent,
        setHeaderMenuError,
        setSelectedPageName,
        setShowPagesMenu,
        visibleFiles: visibleFiles || [],
    });

    const {
        handleCancelEditField,
        handleCreateField,
        handleDeleteField,
        handleMoveField,
        handleSaveFieldEdit,
        handleStartEditField,
    } = useCmsFieldsFlow({
        cmsFields,
        createCmsField,
        deleteCmsField,
        editingFieldId,
        editingFieldName,
        editingFieldType,
        ensureCmsEditorAccess,
        newFieldName,
        newFieldType,
        reorderCmsFields,
        selectedCollectionId,
        setEditingFieldId,
        setEditingFieldName,
        setEditingFieldType,
        setHeaderMenuError,
        setIsReorderingFields,
        setNewFieldName,
        setNewFieldType,
        setPendingFieldId,
        setShowCreateFieldInput,
        updateCmsField,
    });

    const {
        handleCancelCmsItemDraft,
        handleCmsItemDraftChange,
        handleCreateItem,
        handleDeleteItem,
        handleSaveCmsItem,
        handleToggleCmsItemPublish,
    } = useCmsItemsFlow({
        cmsFields,
        cmsItems,
        createCmsItem,
        deleteCmsItem,
        ensureCmsEditorAccess,
        itemDrafts,
        newItemTitle,
        selectedCollectionId,
        setHeaderMenuError,
        setItemDrafts,
        setNewItemTitle,
        setPendingItemId,
        setSavingItemId,
        setShowCreateItemInput,
        updateCmsItemData,
        updateCmsItemPublish,
    });

    const {
        handleConfirmRenameCollection,
        handleCreateCollection,
        handleDeleteCollection,
        handleStartRenameCollection,
    } = useCmsCollectionCrudFlow({
        cmsCollectionsCount: cmsCollections.length,
        collectionRenameName,
        createCmsCollection,
        deleteCmsCollection,
        editingCollectionId,
        ensureCmsEditorAccess,
        newCollectionName,
        selectedCollectionId,
        setCollectionRenameName,
        setCollectionSearchQuery,
        setEditingCollectionId,
        setHeaderMenuError,
        setNewCollectionName,
        setPendingCollectionId,
        setSelectedCollectionId,
        setShowCreateCollectionInput,
        setShowCreateFieldInput,
        setShowCreateItemInput,
        updateCmsCollection,
    });
    const {
        handleCopyCmsAdminLink,
        handleCopyInviteLink,
        handleCreateInvite,
        handleDeleteInvite,
        handleRevokeInvite,
    } = useCmsInviteActions({
        cmsAdminLink,
        createCmsInvite,
        currentProjectId,
        deleteCmsInvite,
        ensureCmsOwnerAccess,
        inviteEmail,
        inviteRole,
        revokeCmsInvite,
        setCopiedCmsAdminLink,
        setCopiedInviteId,
        setHeaderMenuError,
        setInviteEmail,
        setIsSendingInvite,
        userId: user?.id || null,
    });

    const {
        closeCmsImagePicker,
        cmsImagePickerAnchor,
        cmsImagePickerTarget,
        handleOpenCmsItemImagePicker,
        handleSelectCmsItemImage,
        uploadCmsLibraryImageToSupabase,
    } = useCmsImagePickerFlow({
        applyImageToDraft: handleCmsItemDraftChange,
        canAdminUploadContent,
        ensureCmsEditorAccess,
        onRequireAuth: () => setShowAuthModal(true),
        setHeaderMenuError,
        userId: user?.id || null,
    });
    const {
        handleUpdateDynamicItemSlug,
        handleUpdateSeoBinding,
    } = useSeoBindingsFlow({
        selectedProjectPage,
        setHeaderMenuError,
        setIsSavingSeoBindings,
        updatePageSeoBindings,
    });
    const {
        generationFailure,
        handleDismissGenerationFailure,
        handleRetryGeneration,
        handleSendMessage,
    } = useGenerationFlow({
        isAuthenticated,
        currentProjectId,
        currentProject,
        projects,
        viewState,
        selectedModel,
        pendingPageGeneration,
        createProject,
        updateProject,
        refreshProjects,
        saveVersion,
        sessionTokenCountRef,
        setShowAuthModal,
        setCurrentProjectId,
        setViewState,
        setAutoFixCount,
        setIsLoading,
        setGenerationSteps,
        setCurrentBuildPlan,
        setCurrentBuildSummary,
        setSavedFiles,
        setSavedPreviewCode,
        setSavedSignature,
        setDraftFiles,
        setDraftPreviewCode,
        setDraftSignature,
        setHistoryResetKey,
        setSelectedPageName,
        setPendingPageGeneration,
    });

    useEffect(() => {
        if (!pendingPrompt) {
            consumedPendingPromptKeyRef.current = null;
            return;
        }
        if (viewState !== ViewState.BUILDING) return;

        const attachmentKey = (pendingPrompt.attachments || [])
            .map((attachment) => `${attachment.id}:${attachment.url || ''}`)
            .join('|');
        const pendingKey = `${pendingPrompt.content}::${attachmentKey}`;
        if (consumedPendingPromptKeyRef.current === pendingKey) return;
        consumedPendingPromptKeyRef.current = pendingKey;

        void handleSendMessage(pendingPrompt.content, pendingPrompt.attachments);
        consumePendingPrompt();
    }, [consumePendingPrompt, handleSendMessage, pendingPrompt, viewState]);

    useTemplateAdaptBootstrap({
        authLoading,
        isAuthenticated,
        currentProjectId,
        currentProject,
        isLoading,
        pendingTemplateAdapt,
        selectedModel,
        allModels: AI_MODELS,
        sessionAccessToken: session?.access_token,
        isMountedRef,
        setSelectedModel,
        setPendingTemplateAdapt,
        handleSendMessage,
    });

    // Handle editing a user message - deletes all messages after it and resends with new content
    const handleEditMessage = useCallback(async (messageId: string, newContent: string) => {
        if (!currentProject || !currentProjectId) return;
        if (isLoading) return;

        // Find the index of the message being edited
        const messageIndex = currentProject.messages.findIndex((message) => message.id === messageId);
        if (messageIndex === -1) return;

        // Keep only messages up to (but not including) the edited message
        const messagesBeforeEdit = currentProject.messages.slice(0, messageIndex);

        // Update the project with truncated messages
        await updateProject(currentProjectId, {
            messages: messagesBeforeEdit,
        });

        // Send the new message (this will trigger a new generation)
        handleSendMessage(newContent);
    }, [currentProject, currentProjectId, handleSendMessage, isLoading, updateProject]);

    const handleHistoryClick = useCallback(() => {
        if (!currentProjectId) return;
        fetchVersions(currentProjectId);
        setShowVersionHistory(true);
    }, [currentProjectId, fetchVersions]);

    const handleCloseVersionHistory = useCallback(() => {
        setShowVersionHistory(false);
    }, []);

    const handleRevertVersion = useCallback(async (version: import('./hooks/useProjectVersions').ProjectVersion) => {
        if (!currentProject) return;
        await updateProject(currentProject.id, {
            files: version.files,
            previewCode: getPreviewHtml(version.files, version.previewCode),
        });
        await upsertProjectPagesFromFiles(currentProject.id, version.files);
        setShowVersionHistory(false);
        setPreviewingVersion(null);
    }, [currentProject, updateProject]);

    const handleActivePageChange = useCallback((pageName: string) => {
        const next = String(pageName || '').trim();
        if (!next) return;

        const span = timeToNextPaint('switch_page', { pageName: next }, 2);
        setSelectedPageName((prev) => {
            if (prev === next) {
                span.end({ skipped: true });
                return prev;
            }
            return next;
        });
    }, []);

    const { handleAutoFixError } = useAutoFixFlow({
        autoFixCount,
        isLoading,
        currentProjectId,
        currentProject,
        selectedModel,
        sessionTokenCountRef,
        updateProject,
        setAutoFixCount,
        setIsLoading,
        setIsAutoFixing,
        setGenerationSteps,
        setCurrentBuildPlan,
        setCurrentBuildSummary,
        setSavedFiles,
        setSavedPreviewCode,
        setSavedSignature,
        setDraftFiles,
        setDraftPreviewCode,
        setDraftSignature,
        setHistoryResetKey,
    });

    const {
        handleAutoFixWithClear,
        handleCaptureError,
        handleDismissError,
    } = usePreviewErrorFlow({
        handleAutoFixError,
        isLoading,
        pendingError,
        setPendingError,
    });

    const chatInterfaceProps = useMemo<ChatInterfaceProps>(() => ({
        messages: currentProjectMessages,
        onSendMessage: handleSendMessage,
        viewState: ViewState.BUILDING,
        isLoading,
        generationSteps,
        buildPlan: currentBuildPlan,
        buildSummary: currentBuildSummary,
        generationError: generationFailure?.message || null,
        onRetryGeneration: generationFailure ? handleRetryGeneration : undefined,
        onDismissGenerationError: generationFailure ? handleDismissGenerationFailure : undefined,
        projects,
        onSelectProject: handleSelectProject,
        onDeleteProject: handleDeleteProject,
        onPinProject: handlePinProject,
        versions,
        versionsLoading,
        currentFiles: currentProjectFiles,
        showVersionHistory,
        onHistoryClick: handleHistoryClick,
        onCloseVersionHistory: handleCloseVersionHistory,
        onRevert: handleRevertVersion,
        onPreviewVersion: setPreviewingVersion,
        previewingVersionId: previewingVersion?.id || null,
        userEmail: user?.email,
        pendingError,
        onAutoFix: handleAutoFixWithClear,
        onDismissError: handleDismissError,
        isAutoFixing,
        inputPlaceholder: pendingPageInputPlaceholder,
        quickPrompts: pendingPageQuickPrompts,
        selectedModel,
        onSelectModel: setSelectedModel,
        configuredProviders,
        isFreePlan,
        onEditMessage: handleEditMessage,
    }), [
        configuredProviders,
        currentBuildPlan,
        currentBuildSummary,
        currentProjectFiles,
        currentProjectMessages,
        generationFailure,
        generationSteps,
        handleAutoFixWithClear,
        handleCloseVersionHistory,
        handleDeleteProject,
        handleDismissError,
        handleDismissGenerationFailure,
        handleEditMessage,
        handleHistoryClick,
        handlePinProject,
        handleRetryGeneration,
        handleRevertVersion,
        handleSelectProject,
        handleSendMessage,
        isAutoFixing,
        isLoading,
        pendingError,
        pendingPageInputPlaceholder,
        pendingPageQuickPrompts,
        previewingVersion?.id,
        projects,
        selectedModel,
        isFreePlan,
        setSelectedModel,
        showVersionHistory,
        user?.email,
        versions,
        versionsLoading,
    ]);

    // Root App handles auth-loading and shared-project views.
    return (
        <>
            {/* Share Modal */}
            {currentProject && isAuthenticated && showShareModal ? (
                <ShareModal
                    isOpen={showShareModal}
                    onClose={() => setShowShareModal(false)}
                    projectName={currentProject.name}
                    shareId={currentProject.shareId}
                    isPublic={currentProject.isPublic || false}
                    onShare={async () => {
                        const shareId = await shareProject(currentProject.id);
                        return shareId;
                    }}
                    onUnshare={async () => {
                        await unshareProject(currentProject.id);
                    }}
                />
            ) : null}

            {/* Publish Modal */}
            {currentProject && showPublishPanel ? (
                <PublishPanel
                    isOpen={showPublishPanel}
                    onClose={() => setShowPublishPanel(false)}
                    projectId={currentProject.id}
                    defaultName={currentProject.name}
                    defaultAuthor={user?.email?.split('@')[0] || 'You'}
                    defaultPageSlug={selectedPageSlug || 'home'}
                    buildSummary={publishBuildSummary || undefined}
                    latestPrompt={latestPublishPrompt || undefined}
                    projectPages={projectPages.map((page) => ({ pageSlug: page.pageSlug, name: page.name }))}
                    files={previewingVersion?.files || currentProject.files || []}
                    canPublish={Boolean(user?.id)}
                />
            ) : null}

            {cmsImagePickerTarget ? (
                <BackgroundImageModal
                    isOpen={Boolean(cmsImagePickerTarget)}
                    anchorRect={cmsImagePickerAnchor}
                    onClose={closeCmsImagePicker}
                    canUpload={Boolean(user?.id && canAdminUploadContent)}
                    onRequestSignIn={onAuthClick}
                    onUploadFile={uploadCmsLibraryImageToSupabase}
                    onSelectImage={({ url }) => handleSelectCmsItemImage(url)}
                />
            ) : null}

            {showCmsImportModal ? (
                <CmsImportModal
                    isOpen={showCmsImportModal}
                    cmsCollections={cmsCollections}
                    cmsImportStep={cmsImportStep}
                    cmsImportPreview={cmsImportPreview}
                    cmsImportPreviewRows={cmsImportPreviewRows}
                    cmsImportPreviewSource={cmsImportPreviewSource}
                    cmsImportTarget={cmsImportTarget}
                    cmsImportCollectionName={cmsImportCollectionName}
                    cmsImportExistingCollectionId={cmsImportExistingCollectionId}
                    cmsImportSource={cmsImportSource}
                    cmsImportLink={cmsImportLink}
                    cmsImportData={cmsImportData}
                    cmsImportFirstRowHeader={cmsImportFirstRowHeader}
                    cmsImportError={cmsImportError}
                    canPreviewCmsImport={canPreviewCmsImport}
                    isCmsImporting={isCmsImporting}
                    isCmsImportFetching={isCmsImportFetching}
                    onClose={handleCloseCmsImportModal}
                    onPreview={() => void handlePreviewCmsImport()}
                    onConfirm={() => void handleConfirmCmsImport()}
                    setCmsImportStep={setCmsImportStep}
                    setCmsImportPreviewSource={setCmsImportPreviewSource}
                    setCmsImportError={setCmsImportError}
                    setCmsImportSource={setCmsImportSource}
                    setCmsImportLink={setCmsImportLink}
                    setCmsImportData={setCmsImportData}
                    setCmsImportFirstRowHeader={setCmsImportFirstRowHeader}
                    setCmsImportTarget={setCmsImportTarget}
                    setCmsImportCollectionName={setCmsImportCollectionName}
                    setCmsImportExistingCollectionId={setCmsImportExistingCollectionId}
                />
            ) : null}

            <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
                <div
                    className="flex w-full h-full"
                    style={{ display: viewState === ViewState.BUILDING ? 'flex' : 'none' }}
                    aria-hidden={viewState !== ViewState.BUILDING}
                >
                    {/* Left Column: Header + Chat */}
                    <div
                        className={`
                                h-full shrink-0 overflow-hidden
                            `}
                            style={{
                                maxWidth: isSidebarHidden ? '0px' : '477px',
                                opacity: isSidebarHidden ? 0 : 1,
                            }}
                        > 
                            <div className="flex flex-col h-full w-[38vw] min-w-[333px] max-w-[477px] border-r border-border"> 
                                <div ref={headerMenuRef} className="relative shrink-0">
                                    <HeaderBar
                                        currentProjectId={currentProjectId}
                                        onHome={() => {
                                            handleAttemptExitToHome();
                                        }}
                                        currentPageLabel={currentPageLabel}
                                        showVersionHistory={showVersionHistory}
                                        onVersionHistoryClick={() => {
                                            if (currentProjectId) {
                                                fetchVersions(currentProjectId);
                                                setShowVersionHistory(true);
                                                setShowProjects(false);
                                                setShowPagesMenu(false);
                                                setShowCmsMenu(false);
                                                setShowCreatePageInput(false);
                                                setShowCreateCollectionInput(false);
                                                setShowCreateFieldInput(false);
                                                setShowCreateItemInput(false);
                                                setEditingPageName(null);
                                                setEditingCollectionId(null);
                                                setItemDrafts({});
                                                setSavingItemId(null);
                                                setIsSavingSeoBindings(false);
                                                setIsSavingPageTransition(false);
                                                setSelectedCollectionId(null);
                                                setCollectionSearchQuery('');
                                                setCmsMenuView('collections');
                                                setShowCmsImportModal(false);
                                            }
                                        }}
                                        onCloseVersionHistory={() => setShowVersionHistory(false)}
                                        onToggleProjects={() => {
                                            setShowProjects(!showProjects);
                                            if (showVersionHistory) setShowVersionHistory(false);
                                            setShowPagesMenu(false);
                                            setShowCmsMenu(false);
                                            setShowCreatePageInput(false);
                                            setShowCreateCollectionInput(false);
                                            setShowCreateFieldInput(false);
                                            setShowCreateItemInput(false);
                                            setEditingPageName(null);
                                            setEditingCollectionId(null);
                                            setItemDrafts({});
                                            setSavingItemId(null);
                                            setIsSavingSeoBindings(false);
                                            setIsSavingPageTransition(false);
                                            setSelectedCollectionId(null);
                                            setCollectionSearchQuery('');
                                            setCmsMenuView('collections');
                                            setShowCmsImportModal(false);
                                        }}
                                        onPagesClick={() => {
                                            setShowPagesMenu(!showPagesMenu);
                                            setShowCmsMenu(false);
                                            setShowCreateCollectionInput(false);
                                            setShowCreateFieldInput(false);
                                            setShowCreateItemInput(false);
                                            setItemDrafts({});
                                            setSavingItemId(null);
                                            setIsSavingSeoBindings(false);
                                            setIsSavingPageTransition(false);
                                            setSelectedCollectionId(null);
                                            setEditingPageName(null);
                                            setEditingCollectionId(null);
                                            setCollectionSearchQuery('');
                                            setCmsMenuView('collections');
                                            setShowCmsImportModal(false);
                                            if (showVersionHistory) setShowVersionHistory(false);
                                            setHeaderMenuError(null);
                                        }}
                                        onCmsClick={() => {
                                            setShowCmsMenu(!showCmsMenu);
                                            setShowPagesMenu(false);
                                            setShowCreatePageInput(false);
                                            setShowCreateCollectionInput(false);
                                            setShowCreateFieldInput(false);
                                            setShowCreateItemInput(false);
                                            setEditingPageName(null);
                                            setEditingCollectionId(null);
                                            setItemDrafts({});
                                            setSavingItemId(null);
                                            setIsSavingSeoBindings(false);
                                            setIsSavingPageTransition(false);
                                            setSelectedCollectionId(null);
                                            setCollectionSearchQuery('');
                                            setCmsMenuView('collections');
                                            setShowCmsImportModal(false);
                                            if (showVersionHistory) setShowVersionHistory(false);
                                            setHeaderMenuError(null);
                                        }}
                                        showProjects={showProjects}
                                    />

                                    {showPagesMenu && currentProjectId ? (
                                        <div className="absolute right-2 top-[42px] z-[90] w-[320px] rounded-2xl border border-border bg-popover/95 p-2 shadow-xl backdrop-blur">
                                            <div className="px-2 py-1 text-sm font-semibold text-foreground">
                                                {currentProject?.name || 'Pages'}
                                            </div>
                                            <div className="max-h-44 overflow-y-auto px-1 py-1 sidebar-scroll">
                                                {htmlPageFiles.length === 0 ? (
                                                    <div className="px-2 py-3 text-xs text-muted-foreground">No HTML pages yet.</div>
                                                ) : (
                                                    htmlPageFiles.map((fileName, index) => {
                                                        const slug = fileNameToPageSlug(fileName);
                                                        const pageMeta = getPageBySlug(slug);
                                                        const isSelected = selectedPageName === fileName;
                                                        const isEditingRow = editingPageName === fileName;
                                                        const canMoveUp = index > 0;
                                                        const canMoveDown = index < htmlPageFiles.length - 1;
                                                        return (
                                                            isEditingRow ? (
                                                                <div key={fileName} className="flex items-center gap-2 rounded-xl border border-border bg-background px-2 py-2">
                                                                    <input
                                                                        value={pageRenameName}
                                                                        onChange={(event) => setPageRenameName(event.target.value)}
                                                                        onKeyDown={(event) => {
                                                                            if (event.key === 'Enter') {
                                                                                event.preventDefault();
                                                                                void handleConfirmRenamePage();
                                                                            }
                                                                        }}
                                                                        placeholder="Enter page name"
                                                                        className="h-8 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                                                                        autoFocus
                                                                    />
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => void handleConfirmRenamePage()}
                                                                        className="h-8 w-8 rounded-lg bg-primary text-primary-foreground hover:opacity-90 inline-flex items-center justify-center"
                                                                        title="Save name"
                                                                    >
                                                                        <Icons.Check size={14} />
                                                                    </button>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setEditingPageName(null);
                                                                            setPageRenameName('');
                                                                            setHeaderMenuError(null);
                                                                        }}
                                                                        className="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:bg-muted inline-flex items-center justify-center"
                                                                        title="Cancel rename"
                                                                    >
                                                                        <Icons.X size={14} />
                                                                    </button>
                                                                </div>
                                                            ) : (
                                                                <div key={fileName} className="group flex items-center gap-1">
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => {
                                                                            setSelectedPageName(fileName);
                                                                            setShowCreatePageInput(false);
                                                                            setEditingPageName(null);
                                                                        }}
                                                                        className={`flex-1 rounded-xl px-3 py-2 text-left text-sm micro ${isSelected ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/80 hover:text-foreground'}`}
                                                                    >
                                                                        <span>{slug}</span>
                                                                        {pageMeta?.isDynamicPage ? (
                                                                            <span className="ml-2 rounded-full border border-border bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground">
                                                                                Dynamic
                                                                            </span>
                                                                        ) : null}
                                                                    </button>
                                                                    {isSelected ? (
                                                                        <>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => void handleMovePage(fileName, -1)}
                                                                                disabled={!canMoveUp || isReorderingPages}
                                                                                className="h-8 w-8 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground inline-flex items-center justify-center disabled:opacity-40"
                                                                                title="Move page up"
                                                                            >
                                                                                <Icons.ChevronDown size={14} className="rotate-180" />
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => void handleMovePage(fileName, 1)}
                                                                                disabled={!canMoveDown || isReorderingPages}
                                                                                className="h-8 w-8 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground inline-flex items-center justify-center disabled:opacity-40"
                                                                                title="Move page down"
                                                                            >
                                                                                <Icons.ChevronDown size={14} />
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleStartRenamePage(fileName)}
                                                                                className="h-8 w-8 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground inline-flex items-center justify-center"
                                                                                title="Rename page"
                                                                            >
                                                                                <Icons.Pencil size={14} />
                                                                            </button>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => void handleDeletePage(fileName)}
                                                                                className="h-8 w-8 rounded-lg text-muted-foreground hover:bg-red-500/10 hover:text-red-500 inline-flex items-center justify-center"
                                                                                title="Delete page"
                                                                            >
                                                                                <Icons.Trash size={14} />
                                                                            </button>
                                                                        </>
                                                                    ) : null}
                                                                </div>
                                                            )
                                                        );
                                                    })
                                                )}
                                            </div>
                                            {showCreatePageInput ? (
                                                <div className="mt-2 flex items-center gap-2 rounded-xl border border-border bg-background px-2 py-2">
                                                    <input
                                                        value={newPageName}
                                                        onChange={(event) => setNewPageName(event.target.value)}
                                                        onKeyDown={(event) => {
                                                            if (event.key === 'Enter') {
                                                                event.preventDefault();
                                                                void handleCreatePage();
                                                            }
                                                        }}
                                                        placeholder="Enter page name"
                                                        className="h-8 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                                                        autoFocus
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() => void handleCreatePage()}
                                                        className="h-8 w-8 rounded-lg bg-primary text-primary-foreground hover:opacity-90 inline-flex items-center justify-center"
                                                        title="Create page"
                                                    >
                                                        <Icons.Check size={14} />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            setShowCreatePageInput(false);
                                                            setNewPageName('');
                                                            setHeaderMenuError(null);
                                                        }}
                                                        className="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:bg-muted inline-flex items-center justify-center"
                                                        title="Cancel"
                                                    >
                                                        <Icons.X size={14} />
                                                    </button>
                                                </div>
                                            ) : (
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        setShowCreatePageInput(true);
                                                        setEditingPageName(null);
                                                        setPageRenameName('');
                                                    }}
                                                    className="mt-2 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground hover:bg-muted/80"
                                                >
                                                    + Create page
                                                </button>
                                            )}
                                            <div className="mt-2 px-1 text-[11px] text-muted-foreground">
                                                {projectPagesLoading
                                                    ? 'Syncing pages...'
                                                    : `${projectPages.length}/${projectPageLimit} pages`}
                                            </div>
                                            {selectedPageSlug !== 'home' ? (
                                                <div className="mt-3 rounded-xl border border-border bg-background px-2 py-2">
                                                    <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                                                        Page Transitions
                                                    </div>
                                                    <label className="block text-[11px] text-muted-foreground">
                                                        Type
                                                        <select
                                                            value={selectedPageTransitionDraft.type}
                                                            onChange={(event) => handlePageTransitionDraftChange(selectedPageSlug, 'type', event.target.value)}
                                                            className="mt-1 h-8 w-full rounded-lg border border-border bg-card px-2 text-xs text-foreground outline-none"
                                                        >
                                                            {PAGE_TRANSITION_TYPE_OPTIONS.map((option) => (
                                                                <option key={`type-${option}`} value={option}>{option}</option>
                                                            ))}
                                                        </select>
                                                    </label>
                                                    <label className="mt-2 block text-[11px] text-muted-foreground">
                                                        Duration
                                                        <div className="mt-1 flex items-center gap-2">
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                value={selectedPageTransitionDraft.duration}
                                                                onChange={(event) => handlePageTransitionDraftChange(selectedPageSlug, 'duration', event.target.value)}
                                                                className="h-8 flex-1 rounded-lg border border-border bg-card px-2 text-xs text-foreground outline-none"
                                                            />
                                                            <span className="text-[11px] text-muted-foreground">ms</span>
                                                        </div>
                                                    </label>
                                                    <label className="mt-2 block text-[11px] text-muted-foreground">
                                                        Easing
                                                        <select
                                                            value={selectedPageTransitionDraft.easing}
                                                            onChange={(event) => handlePageTransitionDraftChange(selectedPageSlug, 'easing', event.target.value)}
                                                            className="mt-1 h-8 w-full rounded-lg border border-border bg-card px-2 text-xs text-foreground outline-none"
                                                        >
                                                            {PAGE_TRANSITION_EASING_OPTIONS.map((option) => (
                                                                <option key={`easing-${option}`} value={option}>{option}</option>
                                                            ))}
                                                        </select>
                                                    </label>
                                                    <label className="mt-2 block text-[11px] text-muted-foreground">
                                                        Distance
                                                        <div className="mt-1 flex items-center gap-2">
                                                            <input
                                                                type="number"
                                                                min={0}
                                                                value={selectedPageTransitionDraft.distance}
                                                                onChange={(event) => handlePageTransitionDraftChange(selectedPageSlug, 'distance', event.target.value)}
                                                                className="h-8 flex-1 rounded-lg border border-border bg-card px-2 text-xs text-foreground outline-none"
                                                            />
                                                            <span className="text-[11px] text-muted-foreground">px</span>
                                                        </div>
                                                    </label>
                                                    <div className="mt-3 flex items-center justify-end gap-2">
                                                        <button
                                                            type="button"
                                                            onClick={() => void handleSavePageTransition(selectedPageSlug)}
                                                            disabled={isSavingPageTransition}
                                                            className="h-8 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90"
                                                        >
                                                            {isSavingPageTransition ? 'Saving...' : 'Save'}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={() => handleResetPageTransition(selectedPageSlug)}
                                                            disabled={isSavingPageTransition}
                                                            className="h-8 rounded-lg border border-border px-3 text-xs text-muted-foreground hover:bg-muted"
                                                        >
                                                            Reset
                                                        </button>
                                                    </div>
                                                </div>
                                            ) : null}
                                            {selectedProjectPage?.isDynamicPage && selectedProjectPage.cmsCollectionId ? (
                                                <div className="mt-2 rounded-xl border border-border bg-background px-2 py-2">
                                                    <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                                                        Dynamic SEO Bindings
                                                    </div>
                                                    <div className="space-y-2">
                                                        <label className="block text-[11px] text-muted-foreground">
                                                            Item Slug
                                                            <select
                                                                value={selectedProjectPage.cmsItemSlug || ''}
                                                                onChange={(event) => void handleUpdateDynamicItemSlug(event.target.value)}
                                                                disabled={isSavingSeoBindings}
                                                                className="mt-1 h-8 w-full rounded-lg border border-border bg-card px-2 text-xs text-foreground outline-none"
                                                            >
                                                                <option value="">Auto (match page slug)</option>
                                                                {dynamicItemSlugOptions.map((option) => (
                                                                    <option key={`item-${option.value}`} value={option.value}>{option.label}</option>
                                                                ))}
                                                            </select>
                                                        </label>
                                                        <label className="block text-[11px] text-muted-foreground">
                                                            Title Field
                                                            <select
                                                                value={selectedProjectPage.seoCmsTitleField || ''}
                                                                onChange={(event) => void handleUpdateSeoBinding('seoCmsTitleField', event.target.value)}
                                                                disabled={isSavingSeoBindings}
                                                                className="mt-1 h-8 w-full rounded-lg border border-border bg-card px-2 text-xs text-foreground outline-none"
                                                            >
                                                                <option value="">Not set</option>
                                                                {seoFieldOptions.map((option) => (
                                                                    <option key={`title-${option.value}`} value={option.value}>{option.label}</option>
                                                                ))}
                                                            </select>
                                                        </label>
                                                        <label className="block text-[11px] text-muted-foreground">
                                                            Description Field
                                                            <select
                                                                value={selectedProjectPage.seoCmsDescriptionField || ''}
                                                                onChange={(event) => void handleUpdateSeoBinding('seoCmsDescriptionField', event.target.value)}
                                                                disabled={isSavingSeoBindings}
                                                                className="mt-1 h-8 w-full rounded-lg border border-border bg-card px-2 text-xs text-foreground outline-none"
                                                            >
                                                                <option value="">Not set</option>
                                                                {seoFieldOptions.map((option) => (
                                                                    <option key={`desc-${option.value}`} value={option.value}>{option.label}</option>
                                                                ))}
                                                            </select>
                                                        </label>
                                                        <label className="block text-[11px] text-muted-foreground">
                                                            Keywords Field
                                                            <select
                                                                value={selectedProjectPage.seoCmsKeywordsField || ''}
                                                                onChange={(event) => void handleUpdateSeoBinding('seoCmsKeywordsField', event.target.value)}
                                                                disabled={isSavingSeoBindings}
                                                                className="mt-1 h-8 w-full rounded-lg border border-border bg-card px-2 text-xs text-foreground outline-none"
                                                            >
                                                                <option value="">Not set</option>
                                                                {seoFieldOptions.map((option) => (
                                                                    <option key={`keywords-${option.value}`} value={option.value}>{option.label}</option>
                                                                ))}
                                                            </select>
                                                        </label>
                                                        <label className="block text-[11px] text-muted-foreground">
                                                            Image Field
                                                            <select
                                                                value={selectedProjectPage.seoCmsImageField || ''}
                                                                onChange={(event) => void handleUpdateSeoBinding('seoCmsImageField', event.target.value)}
                                                                disabled={isSavingSeoBindings}
                                                                className="mt-1 h-8 w-full rounded-lg border border-border bg-card px-2 text-xs text-foreground outline-none"
                                                            >
                                                                <option value="">Not set</option>
                                                                {seoFieldOptions.map((option) => (
                                                                    <option key={`image-${option.value}`} value={option.value}>{option.label}</option>
                                                                ))}
                                                            </select>
                                                        </label>
                                                    </div>
                                                    <div className="mt-2 text-[11px] text-muted-foreground">
                                                        {isSavingSeoBindings ? 'Saving dynamic settings...' : 'Item slug and bindings drive dynamic page metadata and rendering.'}
                                                    </div>
                                                </div>
                                            ) : null}
                                            {headerMenuError ? (
                                                <div className="mt-1 px-1 text-[11px] text-red-500">{headerMenuError}</div>
                                            ) : null}
                                        </div>
                                    ) : null}

                                    {showCmsMenu && currentProjectId ? (
                                        <div className="absolute right-2 top-[42px] z-[90] w-[420px] max-w-[calc(100vw-16px)] overflow-hidden rounded-2xl border border-border bg-popover/95 shadow-xl backdrop-blur">
                                            {!selectedCollection ? (
                                                <>
                                                    <div className="flex items-center justify-between px-3 py-2.5">
                                                        <div className="text-sm font-semibold text-foreground">Collections</div>
                                                        <div className="flex items-center gap-3">
                                                            <button
                                                                type="button"
                                                                onClick={handleOpenCmsImportModal}
                                                                className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
                                                            >
                                                                <Icons.Download size={13} className="rotate-180" />
                                                                <span>Import</span>
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setCmsMenuView((prev) => (prev === 'invite' ? 'collections' : 'invite'));
                                                                    setShowCreateCollectionInput(false);
                                                                    setEditingCollectionId(null);
                                                                    setCollectionRenameName('');
                                                                    setHeaderMenuError(null);
                                                                }}
                                                                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-sm ${
                                                                    cmsMenuView === 'invite'
                                                                        ? 'border-foreground/50 text-foreground'
                                                                        : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
                                                                }`}
                                                            >
                                                                <Icons.User size={13} />
                                                                <span>Invite</span>
                                                            </button>
                                                        </div>
                                                    </div>
                                                    {cmsMenuView === 'collections' ? (
                                                        <>
                                                            {cmsCollections.length > 0 ? (
                                                                <div className="border-t border-border px-3 py-2.5">
                                                                    <div className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2">
                                                                        <Icons.Search size={14} className="text-muted-foreground" />
                                                                        <input
                                                                            value={collectionSearchQuery}
                                                                            onChange={(event) => setCollectionSearchQuery(event.target.value)}
                                                                            placeholder="Search collections..."
                                                                            className="h-6 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
                                                                        />
                                                                    </div>
                                                                </div>
                                                            ) : null}
                                                            <div className={`${cmsCollections.length > 0 ? 'max-h-[210px] overflow-y-auto px-2 pb-2 sidebar-scroll' : ''}`}>
                                                        {cmsLoading ? (
                                                            <div className="px-2 py-3 text-xs text-muted-foreground">Loading collections...</div>
                                                        ) : cmsCollections.length === 0 ? (
                                                            <div className="flex min-h-[230px] flex-col items-center justify-center border-y border-border px-4 py-6 text-center">
                                                                <span className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-border bg-background text-muted-foreground">
                                                                    <Icons.Box size={20} />
                                                                </span>
                                                                <div className="mt-4 text-base text-muted-foreground">
                                                                    Create up to 1 collection and 100 items.
                                                                </div>
                                                                <div className="text-base font-semibold text-foreground">
                                                                    Upgrade for more.
                                                                </div>
                                                            </div>
                                                        ) : filteredCmsCollections.length === 0 ? (
                                                            <div className="px-2 py-3 text-xs text-muted-foreground">No collections found.</div>
                                                        ) : (
                                                            filteredCmsCollections.map((collection) => {
                                                                const isRenaming = editingCollectionId === collection.id;
                                                                return (
                                                                    <div key={collection.id} className="group mb-1 rounded-xl px-3 py-2.5 transition-colors hover:bg-muted/60">
                                                                        {isRenaming ? (
                                                                            <div className="flex items-center gap-2">
                                                                                <input
                                                                                    value={collectionRenameName}
                                                                                    onChange={(event) => setCollectionRenameName(event.target.value)}
                                                                                    onKeyDown={(event) => {
                                                                                        if (event.key === 'Enter') {
                                                                                            event.preventDefault();
                                                                                            void handleConfirmRenameCollection();
                                                                                        }
                                                                                    }}
                                                                                    className="h-8 flex-1 bg-transparent text-sm outline-none"
                                                                                    autoFocus
                                                                                />
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => void handleConfirmRenameCollection()}
                                                                                    disabled={pendingCollectionId === collection.id}
                                                                                    className="h-8 w-8 rounded-lg bg-primary text-primary-foreground inline-flex items-center justify-center disabled:opacity-50"
                                                                                >
                                                                                    <Icons.Check size={14} />
                                                                                </button>
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => {
                                                                                        setEditingCollectionId(null);
                                                                                        setCollectionRenameName('');
                                                                                        setHeaderMenuError(null);
                                                                                    }}
                                                                                    className="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:bg-muted inline-flex items-center justify-center"
                                                                                >
                                                                                    <Icons.X size={14} />
                                                                                </button>
                                                                            </div>
                                                                        ) : (
                                                                            <div
                                                                                role="button"
                                                                                tabIndex={0}
                                                                                onClick={() => {
                                                                                    setSelectedCollectionId(collection.id);
                                                                                    setCollectionPanelView('items');
                                                                                    setShowCreateCollectionInput(false);
                                                                                    setHeaderMenuError(null);
                                                                                }}
                                                                                onKeyDown={(event) => {
                                                                                    if (event.key === 'Enter' || event.key === ' ') {
                                                                                        event.preventDefault();
                                                                                        setSelectedCollectionId(collection.id);
                                                                                        setCollectionPanelView('items');
                                                                                        setShowCreateCollectionInput(false);
                                                                                        setHeaderMenuError(null);
                                                                                    }
                                                                                }}
                                                                                className="flex cursor-pointer items-center justify-between gap-2"
                                                                            >
                                                                                <div className="flex min-w-0 flex-1 items-center gap-2 text-left">
                                                                                    <Icons.Box size={15} className="text-muted-foreground" />
                                                                                    <span className="truncate text-base font-semibold text-foreground">{collection.name}</span>
                                                                                </div>
                                                                                <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={(event) => {
                                                                                            event.stopPropagation();
                                                                                            setSelectedCollectionId(collection.id);
                                                                                            setCollectionPanelView('fields');
                                                                                            setHeaderMenuError(null);
                                                                                        }}
                                                                                        className="h-7 w-7 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground inline-flex items-center justify-center"
                                                                                        title="Collection settings"
                                                                                    >
                                                                                        <Icons.Settings size={13} />
                                                                                    </button>
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={(event) => {
                                                                                            event.stopPropagation();
                                                                                            handleStartRenameCollection(collection.id, collection.name);
                                                                                        }}
                                                                                        className="h-7 w-7 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground inline-flex items-center justify-center"
                                                                                        title="Rename collection"
                                                                                    >
                                                                                        <Icons.Pencil size={13} />
                                                                                    </button>
                                                                                    <button
                                                                                        type="button"
                                                                                        onClick={(event) => {
                                                                                            event.stopPropagation();
                                                                                            void handleDeleteCollection(collection.id, collection.name);
                                                                                        }}
                                                                                        disabled={pendingCollectionId === collection.id}
                                                                                        className="h-7 w-7 rounded-lg text-muted-foreground hover:bg-red-500/10 hover:text-red-500 inline-flex items-center justify-center disabled:opacity-40"
                                                                                        title="Delete collection"
                                                                                    >
                                                                                        <Icons.Trash size={13} />
                                                                                    </button>
                                                                                </div>
                                                                            </div>
                                                                        )}
                                                                    </div>
                                                                );
                                                            })
                                                        )}
                                                    </div>
                                                    <div className="border-t border-border px-2 py-2">
                                                    {showCreateCollectionInput ? (
                                                        <div className="flex items-center gap-2 rounded-xl border border-border bg-background px-2 py-2">
                                                            <input
                                                                value={newCollectionName}
                                                                onChange={(event) => setNewCollectionName(event.target.value)}
                                                                onKeyDown={(event) => {
                                                                    if (event.key === 'Enter') {
                                                                        event.preventDefault();
                                                                        void handleCreateCollection();
                                                                    }
                                                                }}
                                                                placeholder="new"
                                                                className="h-8 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                                                                autoFocus
                                                            />
                                                            <button
                                                                type="button"
                                                                onClick={() => void handleCreateCollection()}
                                                                className="h-8 w-8 rounded-lg bg-primary text-primary-foreground inline-flex items-center justify-center"
                                                            >
                                                                <Icons.Check size={14} />
                                                            </button>
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setShowCreateCollectionInput(false);
                                                                    setNewCollectionName('');
                                                                    setHeaderMenuError(null);
                                                                }}
                                                                className="h-8 w-8 rounded-lg border border-border text-muted-foreground hover:bg-muted inline-flex items-center justify-center"
                                                            >
                                                                <Icons.X size={14} />
                                                            </button>
                                                        </div>
                                                    ) : (
                                                        <div className="grid grid-cols-3 gap-2">
                                                            <button
                                                                type="button"
                                                                onClick={() => {
                                                                    setShowCreateCollectionInput(true);
                                                                    setEditingCollectionId(null);
                                                                    setCollectionRenameName('');
                                                                    setHeaderMenuError(null);
                                                                }}
                                                                className="h-10 rounded-xl border border-border bg-background text-sm text-foreground hover:bg-muted/80"
                                                            >
                                                                + Add
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="h-10 rounded-xl border border-border bg-background text-sm text-muted-foreground opacity-60"
                                                            >
                                                                Generate
                                                            </button>
                                                            <button
                                                                type="button"
                                                                className="h-10 rounded-xl border border-border bg-background text-sm text-muted-foreground opacity-60"
                                                            >
                                                                Prompt
                                                            </button>
                                                        </div>
                                                    )}
                                                    </div>
                                                        </>
                                                    ) : null}
                                                    {cmsMenuView === 'invite' ? (
                                                        <section className="border-t border-border px-3 py-2.5">
                                                            <div className="mb-2 text-base font-semibold text-foreground">Invite</div>
                                                            <div className="flex items-center gap-2">
                                                                <input
                                                                    value={inviteEmail}
                                                                    onChange={(event) => setInviteEmail(event.target.value)}
                                                                    onKeyDown={(event) => {
                                                                        if (event.key === 'Enter') {
                                                                            event.preventDefault();
                                                                            void handleCreateInvite();
                                                                        }
                                                                    }}
                                                                    placeholder="name@email.com"
                                                                    className="h-9 flex-1 rounded-lg border border-border bg-card px-2.5 text-xs text-foreground outline-none placeholder:text-muted-foreground"
                                                                />
                                                                <select
                                                                    value={inviteRole}
                                                                    onChange={(event) => setInviteRole(event.target.value as CmsInviteRole)}
                                                                    className="h-9 rounded-lg border border-border bg-card px-2.5 text-xs text-foreground outline-none"
                                                                >
                                                                    <option value="editor">Editor</option>
                                                                    <option value="viewer">Viewer</option>
                                                                </select>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => void handleCreateInvite()}
                                                                    disabled={isSendingInvite}
                                                                    className="h-9 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
                                                                >
                                                                    {isSendingInvite ? 'Sending...' : 'Send'}
                                                                </button>
                                                            </div>

                                                            <div className="mt-3 flex items-center justify-between rounded-lg border border-border bg-card px-2.5 py-2">
                                                                <div className="flex items-start gap-2">
                                                                    <span className="mt-0.5 inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary/20 text-primary">
                                                                        <Icons.Link size={13} />
                                                                    </span>
                                                                    <div>
                                                                        <div className="text-xs font-medium text-foreground">CMS Admin Link</div>
                                                                        <div className="text-xs text-muted-foreground">Invited members can edit CMS</div>
                                                                    </div>
                                                                </div>
                                                                <button
                                                                    type="button"
                                                                    onClick={() => void handleCopyCmsAdminLink()}
                                                                    className="h-7 rounded-lg border border-border px-2.5 text-xs text-foreground hover:bg-muted"
                                                                >
                                                                    {copiedCmsAdminLink ? 'Copied' : 'Copy'}
                                                                </button>
                                                            </div>

                                                                <div className="mt-2.5 space-y-1.5">
                                                                <div className="flex items-center justify-between rounded-lg border border-border bg-card px-2.5 py-2">
                                                                    <div className="flex items-center gap-2">
                                                                        <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-fuchsia-600 text-[10px] font-semibold text-white">
                                                                            {cmsOwnerLabel.slice(0, 1).toUpperCase()}
                                                                        </span>
                                                                        <div>
                                                                            <div className="text-xs font-medium text-foreground">{cmsOwnerLabel}</div>
                                                                            <div className="text-xs text-muted-foreground">Owner</div>
                                                                        </div>
                                                                    </div>
                                                                    <div className="text-xs text-muted-foreground">Viewing now</div>
                                                                </div>
                                                                {cmsInvitesLoading ? (
                                                                    <div className="px-1 py-2 text-xs text-muted-foreground">Loading invites...</div>
                                                                ) : cmsInvites.map((invite) => (
                                                                    <div key={invite.id} className="flex items-center justify-between rounded-lg border border-border bg-card px-2.5 py-2">
                                                                        <div className="min-w-0">
                                                                            <div className="truncate text-xs font-medium text-foreground">{invite.email}</div>
                                                                            <div className="text-xs text-muted-foreground capitalize">{invite.role} • {invite.status}</div>
                                                                        </div>
                                                                        <div className="flex items-center gap-1">
                                                                            {invite.status !== 'revoked' ? (
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => void handleCopyInviteLink(invite.id, invite.inviteToken)}
                                                                                    className="h-6 rounded-lg border border-border px-2 text-[11px] text-muted-foreground hover:bg-muted"
                                                                                >
                                                                                    {copiedInviteId === invite.id ? 'Copied' : 'Link'}
                                                                                </button>
                                                                            ) : null}
                                                                            {invite.status !== 'revoked' ? (
                                                                                <button
                                                                                    type="button"
                                                                                    onClick={() => void handleRevokeInvite(invite.id)}
                                                                                    className="h-6 rounded-lg border border-border px-2 text-[11px] text-muted-foreground hover:bg-muted"
                                                                                >
                                                                                    Revoke
                                                                                </button>
                                                                            ) : null}
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => void handleDeleteInvite(invite.id)}
                                                                                className="h-6 w-6 rounded-lg text-muted-foreground hover:bg-red-500/10 hover:text-red-500 inline-flex items-center justify-center"
                                                                                title="Delete invite"
                                                                            >
                                                                                <Icons.X size={11} />
                                                                            </button>
                                                                        </div>
                                                                    </div>
                                                                ))}
                                                            </div>
                                                        </section>
                                                    ) : null}
                                                </>
                                            ) : (
                                                <>
                                                    <div className="mb-1 flex items-center justify-between px-2 py-1.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => {
                                                                setSelectedCollectionId(null);
                                                                setCollectionPanelView('items');
                                                                setEditingFieldId(null);
                                                                setEditingFieldName('');
                                                                setEditingFieldType('text');
                                                                setShowCreateFieldInput(false);
                                                                setShowCreateItemInput(false);
                                                                setHeaderMenuError(null);
                                                            }}
                                                            className="inline-flex h-7 items-center gap-1 rounded-lg px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                                                        >
                                                            <Icons.ChevronLeft size={14} />
                                                            <span>Back</span>
                                                        </button>
                                                        <div className="text-base font-semibold text-foreground">{selectedCollection.name}</div>
                                                        <div className="h-7 w-10" />
                                                    </div>
                                                    {collectionPanelView === 'fields' ? (
                                                        <button
                                                            type="button"
                                                            onClick={() => void handleCreateDynamicPage({
                                                                collectionId: selectedCollection.id,
                                                                pageName: `${selectedCollection.name} Template`,
                                                            })}
                                                            className="mb-2 w-full rounded-lg border border-border bg-background px-2 py-2 text-left text-xs text-foreground hover:bg-muted/80"
                                                        >
                                                            + Create dynamic page
                                                        </button>
                                                    ) : null}
                                                    <div className="max-h-[320px] space-y-3 overflow-y-auto px-1 py-1 sidebar-scroll">
                                                        {collectionPanelView === 'fields' ? (
                                                        <section className="rounded-xl border border-border bg-background/70 p-2">
                                                            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Fields</div>
                                                            {cmsDetailsLoading ? (
                                                                <div className="px-1 py-2 text-xs text-muted-foreground">Loading fields...</div>
                                                            ) : cmsFields.length === 0 ? (
                                                                <div className="px-1 py-2 text-xs text-muted-foreground">No fields yet.</div>
                                                            ) : (
                                                                <div className="space-y-1">
                                                                    {cmsFields.map((field, index) => (
                                                                        <div key={field.id} className="rounded-lg border border-border bg-card px-2 py-2">
                                                                            {editingFieldId === field.id ? (
                                                                                <div className="space-y-2">
                                                                                    <input
                                                                                        value={editingFieldName}
                                                                                        onChange={(event) => setEditingFieldName(event.target.value)}
                                                                                        onKeyDown={(event) => {
                                                                                            if (event.key === 'Enter') {
                                                                                                event.preventDefault();
                                                                                                void handleSaveFieldEdit();
                                                                                            }
                                                                                        }}
                                                                                        className="h-8 w-full rounded-lg border border-border bg-background px-2 text-xs text-foreground outline-none"
                                                                                        autoFocus
                                                                                    />
                                                                                    <select
                                                                                        value={editingFieldType}
                                                                                        onChange={(event) => setEditingFieldType(event.target.value as CmsFieldType)}
                                                                                        className="h-8 w-full rounded-lg border border-border bg-background px-2 text-xs text-foreground outline-none"
                                                                                    >
                                                                                        {CMS_FIELD_TYPE_OPTIONS.map((fieldType) => (
                                                                                            <option key={fieldType} value={fieldType}>
                                                                                                {fieldType}
                                                                                            </option>
                                                                                        ))}
                                                                                    </select>
                                                                                    <div className="flex items-center gap-2">
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => void handleSaveFieldEdit()}
                                                                                            disabled={pendingFieldId === field.id}
                                                                                            className="h-7 rounded-lg border border-border px-2 text-xs text-foreground hover:bg-muted disabled:opacity-40"
                                                                                        >
                                                                                            Save
                                                                                        </button>
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={handleCancelEditField}
                                                                                            disabled={pendingFieldId === field.id}
                                                                                            className="h-7 rounded-lg border border-border px-2 text-xs text-muted-foreground hover:bg-muted disabled:opacity-40"
                                                                                        >
                                                                                            Cancel
                                                                                        </button>
                                                                                    </div>
                                                                                </div>
                                                                            ) : (
                                                                                <div className="flex items-start justify-between gap-2">
                                                                                    <div className="min-w-0">
                                                                                        <div className="text-xs font-medium text-foreground">{field.name}</div>
                                                                                        <div className="text-[11px] text-muted-foreground">
                                                                                            {field.fieldType} - {field.slug}
                                                                                        </div>
                                                                                    </div>
                                                                                    <div className="flex items-center gap-1">
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => void handleMoveField(field.id, -1)}
                                                                                            disabled={index === 0 || isReorderingFields || pendingFieldId === field.id}
                                                                                            className="h-6 w-6 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground inline-flex items-center justify-center disabled:opacity-40"
                                                                                            title="Move field up"
                                                                                        >
                                                                                            <Icons.ChevronDown size={12} className="rotate-180" />
                                                                                        </button>
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => void handleMoveField(field.id, 1)}
                                                                                            disabled={index === cmsFields.length - 1 || isReorderingFields || pendingFieldId === field.id}
                                                                                            className="h-6 w-6 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground inline-flex items-center justify-center disabled:opacity-40"
                                                                                            title="Move field down"
                                                                                        >
                                                                                            <Icons.ChevronDown size={12} />
                                                                                        </button>
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => handleStartEditField(field.id)}
                                                                                            disabled={pendingFieldId === field.id}
                                                                                            className="h-6 w-6 rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground inline-flex items-center justify-center disabled:opacity-40"
                                                                                            title="Edit field"
                                                                                        >
                                                                                            <Icons.Pencil size={12} />
                                                                                        </button>
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => void handleDeleteField(field.id)}
                                                                                            disabled={pendingFieldId === field.id}
                                                                                            className="h-6 w-6 rounded-lg text-muted-foreground hover:bg-red-500/10 hover:text-red-500 inline-flex items-center justify-center disabled:opacity-40"
                                                                                            title="Delete field"
                                                                                        >
                                                                                            <Icons.Trash size={12} />
                                                                                        </button>
                                                                                    </div>
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    ))}
                                                                </div>
                                                            )}
                                                            {showCreateFieldInput ? (
                                                                <div className="mt-2 rounded-lg border border-border bg-card p-2">
                                                                    <input
                                                                        value={newFieldName}
                                                                        onChange={(event) => setNewFieldName(event.target.value)}
                                                                        onKeyDown={(event) => {
                                                                            if (event.key === 'Enter') {
                                                                                event.preventDefault();
                                                                                void handleCreateField();
                                                                            }
                                                                        }}
                                                                        placeholder="Field name"
                                                                        className="h-8 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                                                                        autoFocus
                                                                    />
                                                                    <select
                                                                        value={newFieldType}
                                                                        onChange={(event) => setNewFieldType(event.target.value as CmsFieldType)}
                                                                        className="mt-2 h-8 w-full rounded-lg border border-border bg-background px-2 text-xs text-foreground outline-none"
                                                                    >
                                                                        {CMS_FIELD_TYPE_OPTIONS.map((fieldType) => (
                                                                            <option key={fieldType} value={fieldType}>
                                                                                {fieldType}
                                                                            </option>
                                                                        ))}
                                                                    </select>
                                                                    <div className="mt-2 flex items-center gap-2">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => void handleCreateField()}
                                                                            className="h-7 rounded-lg border border-border px-2 text-xs text-foreground hover:bg-muted"
                                                                        >
                                                                            Add
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => {
                                                                                setShowCreateFieldInput(false);
                                                                                setNewFieldName('');
                                                                                setHeaderMenuError(null);
                                                                            }}
                                                                            className="h-7 rounded-lg border border-border px-2 text-xs text-muted-foreground hover:bg-muted"
                                                                        >
                                                                            Cancel
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setEditingFieldId(null);
                                                                        setEditingFieldName('');
                                                                        setEditingFieldType('text');
                                                                        setShowCreateFieldInput(true);
                                                                        setShowCreateItemInput(false);
                                                                    }}
                                                                    className="mt-2 w-full rounded-lg border border-border bg-card px-2 py-2 text-left text-xs text-foreground hover:bg-muted/80"
                                                                >
                                                                    + Add field
                                                                </button>
                                                            )}
                                                        </section>
                                                        ) : null}

                                                        {collectionPanelView === 'items' ? (
                                                        <section className="rounded-xl border border-border bg-background/70 p-2">
                                                            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Items</div>
                                                            {cmsDetailsLoading ? (
                                                                <div className="px-1 py-2 text-xs text-muted-foreground">Loading items...</div>
                                                            ) : cmsItems.length === 0 ? (
                                                                <div className="px-1 py-2 text-xs text-muted-foreground">No items yet.</div>
                                                            ) : (
                                                                <div className="space-y-1">
                                                                    {cmsItems.map((item) => {
                                                                        const title = String(item.data['title'] || item.data['slug'] || 'Untitled item');
                                                                        const draftData = itemDrafts[item.id] || {};
                                                                        const hasPendingDraft = Object.keys(draftData).length > 0;
                                                                        return (
                                                                            <div key={item.id} className="rounded-lg border border-border bg-card px-2 py-2">
                                                                                <div className="flex items-center justify-between gap-2">
                                                                                    <div className="min-w-0">
                                                                                        <div className="truncate text-xs font-medium text-foreground">{title}</div>
                                                                                        <div className="text-[11px] text-muted-foreground">{item.isPublished ? 'Published' : 'Draft'}</div>
                                                                                    </div>
                                                                                    <div className="flex items-center gap-1">
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => void handleToggleCmsItemPublish(item.id, !item.isPublished)}
                                                                                            disabled={pendingItemId === item.id}
                                                                                            className="h-6 rounded-lg border border-border px-2 text-[11px] text-foreground hover:bg-muted disabled:opacity-50"
                                                                                        >
                                                                                            {item.isPublished ? 'Unpublish' : 'Publish'}
                                                                                        </button>
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => void handleDeleteItem(item.id)}
                                                                                            disabled={pendingItemId === item.id}
                                                                                            className="h-6 rounded-lg border border-border px-2 text-[11px] text-muted-foreground hover:bg-red-500/10 hover:text-red-500 disabled:opacity-50"
                                                                                        >
                                                                                            {pendingItemId === item.id ? 'Deleting...' : 'Delete'}
                                                                                        </button>
                                                                                    </div>
                                                                                </div>

                                                                                {cmsFields.length > 0 ? (
                                                                                    <div className="mt-2 space-y-2">
                                                                                        {cmsFields.map((field) => {
                                                                                            const currentValue = draftData[field.slug] ?? item.data[field.slug] ?? '';
                                                                                            const optionValuesRaw = field.options['values'];
                                                                                            const selectOptions = Array.isArray(optionValuesRaw)
                                                                                                ? optionValuesRaw.map((entry) => String(entry))
                                                                                                : [];

                                                                                            if (field.fieldType === 'boolean') {
                                                                                                return (
                                                                                                    <label key={`${item.id}-${field.id}`} className="flex items-center gap-2 text-[11px] text-muted-foreground">
                                                                                                        <input
                                                                                                            type="checkbox"
                                                                                                            checked={Boolean(currentValue)}
                                                                                                            onChange={(event) => handleCmsItemDraftChange(item.id, field.slug, event.target.checked)}
                                                                                                            className="h-3.5 w-3.5 rounded border-border"
                                                                                                        />
                                                                                                        <span>{field.name}</span>
                                                                                                    </label>
                                                                                                );
                                                                                            }

                                                                                            if (field.fieldType === 'richtext') {
                                                                                                return (
                                                                                                    <label key={`${item.id}-${field.id}`} className="block text-[11px] text-muted-foreground">
                                                                                                        {field.name}
                                                                                                        <textarea
                                                                                                            value={String(currentValue ?? '')}
                                                                                                            onChange={(event) => handleCmsItemDraftChange(item.id, field.slug, event.target.value)}
                                                                                                            rows={3}
                                                                                                            className="mt-1 w-full resize-y rounded-lg border border-border bg-background px-2 py-1.5 text-xs text-foreground outline-none"
                                                                                                        />
                                                                                                    </label>
                                                                                                );
                                                                                            }

                                                                                            if (field.fieldType === 'select' && selectOptions.length > 0) {
                                                                                                return (
                                                                                                    <label key={`${item.id}-${field.id}`} className="block text-[11px] text-muted-foreground">
                                                                                                        {field.name}
                                                                                                        <select
                                                                                                            value={String(currentValue ?? '')}
                                                                                                            onChange={(event) => handleCmsItemDraftChange(item.id, field.slug, event.target.value)}
                                                                                                            className="mt-1 h-8 w-full rounded-lg border border-border bg-background px-2 text-xs text-foreground outline-none"
                                                                                                        >
                                                                                                            <option value="">Select</option>
                                                                                                            {selectOptions.map((optionValue) => (
                                                                                                                <option key={`${item.id}-${field.id}-${optionValue}`} value={optionValue}>
                                                                                                                    {optionValue}
                                                                                                                </option>
                                                                                                            ))}
                                                                                                        </select>
                                                                                                    </label>
                                                                                                );
                                                                                            }

                                                                                            if (field.fieldType === 'image') {
                                                                                                const imageUrl = String(currentValue ?? '').trim();
                                                                                                return (
                                                                                                    <div key={`${item.id}-${field.id}`} className="space-y-1 text-[11px] text-muted-foreground">
                                                                                                        <div className="flex items-center justify-between gap-2">
                                                                                                            <span>{field.name}</span>
                                                                                                            {imageUrl ? (
                                                                                                                <button
                                                                                                                    type="button"
                                                                                                                    onClick={() => handleCmsItemDraftChange(item.id, field.slug, '')}
                                                                                                                    className="h-6 rounded-lg border border-border px-2 text-[10px] text-muted-foreground hover:bg-muted"
                                                                                                                >
                                                                                                                    Clear
                                                                                                                </button>
                                                                                                            ) : null}
                                                                                                        </div>
                                                                                                        {imageUrl ? (
                                                                                                            <div
                                                                                                                className="h-20 w-full rounded-lg border border-border bg-cover bg-center"
                                                                                                                style={{ backgroundImage: `url(${imageUrl})` }}
                                                                                                                aria-label={`${field.name} preview`}
                                                                                                            />
                                                                                                        ) : null}
                                                                                                        <div className="flex items-center gap-2">
                                                                                                            <input
                                                                                                                type="url"
                                                                                                                value={imageUrl}
                                                                                                                onChange={(event) => handleCmsItemDraftChange(item.id, field.slug, event.target.value)}
                                                                                                                placeholder="https://..."
                                                                                                                className="h-8 flex-1 rounded-lg border border-border bg-background px-2 text-xs text-foreground outline-none"
                                                                                                            />
                                                                                                            <button
                                                                                                                type="button"
                                                                                                                onClick={(event) => handleOpenCmsItemImagePicker(item.id, field.slug, event.currentTarget)}
                                                                                                                className="h-8 rounded-lg border border-border bg-background px-2 text-xs text-foreground hover:bg-muted"
                                                                                                            >
                                                                                                                Choose
                                                                                                            </button>
                                                                                                        </div>
                                                                                                    </div>
                                                                                                );
                                                                                            }

                                                                                            const inputType =
                                                                                                field.fieldType === 'number'
                                                                                                    ? 'number'
                                                                                                    : field.fieldType === 'date'
                                                                                                        ? 'date'
                                                                                                        : field.fieldType === 'url' || field.fieldType === 'link'
                                                                                                            ? 'url'
                                                                                                            : 'text';

                                                                                            return (
                                                                                                <label key={`${item.id}-${field.id}`} className="block text-[11px] text-muted-foreground">
                                                                                                    {field.name}
                                                                                                    <input
                                                                                                        type={inputType}
                                                                                                        value={String(currentValue ?? '')}
                                                                                                        onChange={(event) => handleCmsItemDraftChange(item.id, field.slug, event.target.value)}
                                                                                                        className="mt-1 h-8 w-full rounded-lg border border-border bg-background px-2 text-xs text-foreground outline-none"
                                                                                                    />
                                                                                                </label>
                                                                                            );
                                                                                        })}
                                                                                    </div>
                                                                                ) : null}

                                                                                {hasPendingDraft ? (
                                                                                    <div className="mt-2 flex items-center gap-2">
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => void handleSaveCmsItem(item.id)}
                                                                                            disabled={savingItemId === item.id}
                                                                                            className="h-7 rounded-lg border border-border px-2 text-xs text-foreground hover:bg-muted disabled:opacity-50"
                                                                                        >
                                                                                            {savingItemId === item.id ? 'Saving...' : 'Save'}
                                                                                        </button>
                                                                                        <button
                                                                                            type="button"
                                                                                            onClick={() => handleCancelCmsItemDraft(item.id)}
                                                                                            disabled={savingItemId === item.id}
                                                                                            className="h-7 rounded-lg border border-border px-2 text-xs text-muted-foreground hover:bg-muted disabled:opacity-50"
                                                                                        >
                                                                                            Cancel
                                                                                        </button>
                                                                                    </div>
                                                                                ) : null}
                                                                            </div>
                                                                        );
                                                                    })}
                                                                </div>
                                                            )}
                                                            {showCreateItemInput ? (
                                                                <div className="mt-2 rounded-lg border border-border bg-card p-2">
                                                                    <input
                                                                        value={newItemTitle}
                                                                        onChange={(event) => setNewItemTitle(event.target.value)}
                                                                        onKeyDown={(event) => {
                                                                            if (event.key === 'Enter') {
                                                                                event.preventDefault();
                                                                                void handleCreateItem();
                                                                            }
                                                                        }}
                                                                        placeholder="Item title (optional)"
                                                                        className="h-8 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                                                                        autoFocus
                                                                    />
                                                                    <div className="mt-2 flex items-center gap-2">
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => void handleCreateItem()}
                                                                            className="h-7 rounded-lg border border-border px-2 text-xs text-foreground hover:bg-muted"
                                                                        >
                                                                            Add
                                                                        </button>
                                                                        <button
                                                                            type="button"
                                                                            onClick={() => {
                                                                                setShowCreateItemInput(false);
                                                                                setNewItemTitle('');
                                                                                setHeaderMenuError(null);
                                                                            }}
                                                                            className="h-7 rounded-lg border border-border px-2 text-xs text-muted-foreground hover:bg-muted"
                                                                        >
                                                                            Cancel
                                                                        </button>
                                                                    </div>
                                                                </div>
                                                            ) : (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => {
                                                                        setShowCreateItemInput(true);
                                                                        setShowCreateFieldInput(false);
                                                                    }}
                                                                    className="mt-2 w-full rounded-lg border border-border bg-card px-2 py-2 text-left text-xs text-foreground hover:bg-muted/80"
                                                                >
                                                                    + Add item
                                                                </button>
                                                            )}
                                                        </section>
                                                        ) : null}
                                                    </div>
                                                </>
                                            )}
                                            {headerMenuError ? (
                                                <div className="mt-1 px-1 text-[11px] text-red-500">{headerMenuError}</div>
                                            ) : null}
                                        </div>
                                    ) : null}
                                </div>
                                {isDesktopViewport ? (
                                    showProjects ? (
                                        <ProjectsList
                                            projects={projects}
                                            currentProjectId={currentProjectId}
                                            onSelectProject={handleSelectProject}
                                            onNewProject={handleNewProject}
                                            onDeleteProject={handleDeleteProject}
                                            onPinProject={handlePinProject}
                                            onClose={() => setShowProjects(false)}
                                        />
                                    ) : (
                                        <ChatInterface {...chatInterfaceProps} />
                                    )
                                ) : null}
                            </div> 
                        </div> 
 
                        {!isDesktopViewport ? (
                            <div className="md:hidden h-1/2 border-b border-border shrink-0"> 
                                <ChatInterface {...chatInterfaceProps} />
                            </div>
                        ) : null}

                        <div className="flex-1 h-full min-w-0 overflow-hidden">
                            <PreviewWindow
                                projectId={currentProjectId}
                                projects={projects}
                                files={previewingVersion?.files || draftFiles || currentProject?.files || []}
                                previewCode={previewingVersion?.previewCode || draftPreviewCode || currentProject?.previewCode}
                                onFilesChange={previewingVersion ? undefined : handleFilesChange}
                                isDirty={previewingVersion ? false : isDirty}
                                isSavingChanges={isSavingDraft}
                                onSaveChanges={previewingVersion ? undefined : handleSaveDraft}
                                onCancelChanges={previewingVersion ? undefined : handleCancelDraft}
                                historyResetKey={previewingVersion ? 0 : historyResetKey}
                                viewMode={previewMode}
                                onViewModeChange={setPreviewMode}
                                projectTitle={currentProject?.name || ''}
                                isLoading={isLoading}
                                generationSteps={generationSteps}
                                buildPlan={currentBuildPlan}
                                onPreviewError={handleCaptureError}
                                onShareClick={() => setShowShareModal(true)}
                                onPublishClick={() => setShowPublishPanel(true)}
                                canPublish={Boolean(user?.id) && Boolean((previewingVersion?.files || currentProject?.files || []).length)}
                                isPublic={currentProject?.isPublic}
                                publishedSiteUrl={currentProjectSiteUrl}
                                previewingVersion={previewingVersion}
                                onSendPrompt={handleSendMessage}
                                selectedModel={selectedModel}
                                onSelectModel={setSelectedModel}
                                configuredProviders={configuredProviders}
                                isFreePlan={isFreePlan}
                                onRestoreVersion={async () => {
                                    if (previewingVersion && currentProject) {
                                        await updateProject(currentProject.id, {
                                            files: previewingVersion.files,
                                            previewCode: getPreviewHtml(previewingVersion.files, previewingVersion.previewCode),
                                        });
                                        await upsertProjectPagesFromFiles(currentProject.id, previewingVersion.files);
                                        setPreviewingVersion(null);
                                        setShowVersionHistory(false);
                                    }
                                }}
                                onBackToLatest={() => setPreviewingVersion(null)}
                                isSidebarHidden={isSidebarHidden}
                                onToggleSidebar={() => setIsSidebarHidden(!isSidebarHidden)}
                                user={user}
                                onAuthClick={onAuthClick}
                                activePageName={selectedPageName}
                                onActivePageChange={handleActivePageChange}
                                pageTransitions={pageTransitionsByFileName}
                                runtimePageHtml={runtimePageHtml}
                            />
                        </div>
                </div>
            </div>

            {showUnsavedExitToast ? (
                <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[520] max-w-[420px] w-[calc(100vw-2rem)]">
                    <div className="glass-strong glass-border glass-shadow rounded-2xl overflow-hidden">
                        <div className="flex items-start justify-between gap-3 p-3">
                            <div className="flex items-start gap-2 min-w-0">
                                <div className="shrink-0 w-7 h-7 rounded-md bg-amber-500/15 flex items-center justify-center mt-0.5">
                                    <Icons.AlertTriangle size={14} className="text-amber-600 dark:text-amber-300" />
                                </div>
                                <div className="min-w-0">
                                    <div className="text-sm font-semibold text-foreground truncate">Unsaved changes</div>
                                    <div className="text-[11px] text-muted-foreground">
                                        Your edits are applied to the preview, but won&apos;t persist unless you click Save.
                                    </div>
                                    {unsavedExitToastError ? (
                                        <div className="mt-1 text-[11px] text-red-400 font-mono line-clamp-1">
                                            {unsavedExitToastError}
                                        </div>
                                    ) : null}
                                </div>
                            </div>

                            <button
                                type="button"
                                onClick={() => setShowUnsavedExitToast(false)}
                                className="p-2 text-muted-foreground hover:text-foreground hover:bg-muted rounded-full micro"
                                title="Dismiss"
                                disabled={isUnsavedExitToastSaving}
                            >
                                <Icons.X size={14} />
                            </button>
                        </div>

                        <div className="px-3 pb-3 flex items-center justify-end gap-2">
                            <button
                                type="button"
                                onClick={() => setShowUnsavedExitToast(false)}
                                className="px-3 py-2 text-xs font-semibold rounded-full border border-border bg-muted text-muted-foreground hover:text-foreground hover:bg-muted/80 micro"
                                disabled={isUnsavedExitToastSaving}
                            >
                                Keep editing
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    handleCancelDraft();
                                    setShowUnsavedExitToast(false);
                                    performExitToHome();
                                }}
                                className="px-3 py-2 text-xs font-semibold rounded-full border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted micro"
                                disabled={isUnsavedExitToastSaving || isSavingDraft}
                                title="Discard unsaved changes and leave"
                            >
                                Discard &amp; exit
                            </button>
                            <button
                                type="button"
                                onClick={async () => {
                                    setUnsavedExitToastError(null);
                                    setIsUnsavedExitToastSaving(true);
                                    try {
                                        await handleSaveDraft();
                                        setShowUnsavedExitToast(false);
                                        performExitToHome();
                                    } catch (error) {
                                        const message = error instanceof Error ? error.message : 'Failed to save changes.';
                                        setUnsavedExitToastError(message);
                                    } finally {
                                        setIsUnsavedExitToastSaving(false);
                                    }
                                }}
                                className="px-4 py-2 text-xs font-semibold rounded-full bg-primary text-primary-foreground hover:bg-primary/90 micro flex items-center gap-2 shadow-sm active:scale-[0.98] disabled:opacity-60 disabled:pointer-events-none"
                                disabled={isUnsavedExitToastSaving || isSavingDraft}
                                title="Save changes and leave"
                            >
                                {isUnsavedExitToastSaving ? <Icons.Loader2 size={14} className="animate-spin" /> : <Icons.Check size={14} />}
                                Save &amp; exit
                            </button>
                        </div>
                    </div>
                </div>
            ) : null}
        </>
    );
}

