'use client';
/* eslint-disable react-hooks/refs */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { User } from '@supabase/supabase-js';
import type { AIModel, AIProvider, File, GenerationStep, Project } from '../types';
import { Icons } from './ui/Icons';
import { CodeEditor } from './ui/CodeEditor';
import { findPrimaryHtml, setFileContent } from '../lib/siteFiles';
import { generateSnippets, type CodeSnippet } from '../lib/snippets';
import { createDesignBridgeScript } from '../lib/designBridge';
import { BACKGROUND_PRESETS, getActiveBackgroundFromHtml, type BackgroundPreset } from '../lib/backgroundComponents';
import { useElementSize } from '../hooks/useElementSize';
import { usePreviewBridgeMessages } from '../hooks/usePreviewBridgeMessages';
import { usePreviewEditActions } from '../hooks/usePreviewEditActions';
import { usePreviewExportFlow } from '../hooks/usePreviewExportFlow';
import { startPerfSpan, type PerfSpanHandle } from '../lib/perf';
import type { TextLayer } from './preview/DesignPanel';
import type { LayerNode } from './preview/LayersPanel';
import type { ColorsReport, FontsReport } from './SelectionToolsModal';
import { DropdownSelect } from '@/components/ui/dropdown-select';
import { isAdminEmailClient } from '@/lib/admin-access';
import { SHOW_FIGMA_EXPORT_UI } from '@/lib/features';
import {
    BRIDGE_SOURCE,
    clampPreviewZoom,
    escapeRegExp,
    generateBridgeToken,
    getTransitionStartStyle,
    HOVER_ATTR,
    ID_ATTR,
    lineNumberForIndex,
    parseNonNegativeInt,
    parseTransitionType,
    PREVIEW_PIPELINE_CONFIG,
    PREVIEW_ZOOM_OPTIONS,
    PREVIEW_ZOOM_STORAGE_KEY,
    startTagIndexForAttributeIndex,
    stripStudioAttributesFromFragment,
    toCssEasing,
    SELECTED_ATTR,
} from '../lib/preview-window-helpers';
import {
    annotateHtmlForCodeMapping,
    editorLanguageForFileName,
    fileTypeForFileName,
    inlineProjectAssetsForSrcDoc,
    injectDesignBridge,
    injectPreviewRuntime,
    type PreviewPipelineConfig,
} from '../lib/previewPipeline';

type ProjectVersion = import('../hooks/useProjectVersions').ProjectVersion;

const DesignPanel = dynamic(
    () => import('./preview/DesignPanel').then((mod) => mod.DesignPanel),
    { ssr: false }
);
const LayersPanel = dynamic(
    () => import('./preview/LayersPanel').then((mod) => mod.LayersPanel),
    { ssr: false }
);
const SelectionToolsModal = dynamic(
    () => import('./SelectionToolsModal').then((mod) => mod.SelectionToolsModal),
    { ssr: false }
);

type PreviewMode = 'preview' | 'design' | 'code';
type DeviceViewport = 'desktop' | 'tablet' | 'mobile';
type PageTransitionSettings = {
    type: string;
    duration: string;
    easing: string;
    distance: string;
};

interface PreviewWindowProps {
    projectId?: string | null;
    files: File[];
    previewCode?: string;
    onFilesChange?: (files: File[]) => void;
    isDirty?: boolean;
    isSavingChanges?: boolean;
    onSaveChanges?: () => void | Promise<void>;
    onCancelChanges?: () => void;
    historyResetKey?: number;
    viewMode: PreviewMode;
    onViewModeChange: (mode: PreviewMode) => void;
    projectTitle: string;
    isLoading?: boolean;
    generationSteps?: GenerationStep[];
    buildPlan?: string;
    onPreviewError?: (error: string) => void;
    onShareClick?: () => void;
    onPublishClick?: () => void;
    canPublish?: boolean;
    isPublic?: boolean;
    publishedSiteUrl?: string | null;
    previewingVersion?: ProjectVersion | null;
    onRestoreVersion?: () => void;
    onBackToLatest?: () => void;
    isSidebarHidden?: boolean;
    onToggleSidebar?: () => void;
    user?: User | null;
    onAuthClick?: () => void;
    onSendPrompt?: (content: string) => void;
    selectedModel?: AIModel;
    onSelectModel?: (model: AIModel) => void;
    configuredProviders?: Record<AIProvider, boolean>;
    isFreePlan?: boolean;
    projects?: Project[];
    activePageName?: string;
    onActivePageChange?: (pageName: string) => void;
    pageTransitions?: Record<string, PageTransitionSettings>;
    runtimePageHtml?: string | null;
}

type SelectionPayload = {
    id: string;
    tagName: string;
    text: string;
    hasChildElements: boolean;
    attrs: Record<string, string>;
    textLayers?: TextLayer[];
};

const BACKGROUND_PRESETS_CACHE_KEY = 'aether:background-presets:v1';
const BACKGROUND_PRESETS_CACHE_TTL_MS = 2 * 60 * 1000;

type BackgroundPresetsCachePayload = {
    updatedAt: number;
    items: BackgroundPreset[];
};

function readBackgroundPresetsCache(): BackgroundPresetsCachePayload | null {
    if (typeof window === 'undefined') return null;
    try {
        const raw = window.sessionStorage.getItem(BACKGROUND_PRESETS_CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<BackgroundPresetsCachePayload>;
        const updatedAt = Number(parsed.updatedAt);
        if (!Number.isFinite(updatedAt)) return null;
        if (Date.now() - updatedAt > BACKGROUND_PRESETS_CACHE_TTL_MS) return null;
        if (!Array.isArray(parsed.items)) return null;
        return { updatedAt, items: parsed.items };
    } catch {
        return null;
    }
}

function writeBackgroundPresetsCache(payload: BackgroundPresetsCachePayload) {
    if (typeof window === 'undefined') return;
    try {
        window.sessionStorage.setItem(BACKGROUND_PRESETS_CACHE_KEY, JSON.stringify(payload));
    } catch {
        // Ignore cache write failures.
    }
}

export const PreviewWindow: React.FC<PreviewWindowProps> = ({
    projectId,
    files,
    previewCode,
    onFilesChange,
    isDirty = false,
    isSavingChanges = false,
    onSaveChanges,
    onCancelChanges,
    historyResetKey = 0,
    viewMode,
    onViewModeChange,
    projectTitle,
    isLoading = false,
    generationSteps = [],
    buildPlan = '',
    onPreviewError,
    onShareClick,
    onPublishClick,
    canPublish = false,
    isPublic = false,
    publishedSiteUrl = null,
    previewingVersion,
    onRestoreVersion,
    onBackToLatest,
    isSidebarHidden = false,
    onToggleSidebar,
    user,
    onAuthClick,
    onSendPrompt,
    selectedModel,
    onSelectModel,
    configuredProviders,
    isFreePlan = false,
    projects = [],
    activePageName: controlledPageName,
    onActivePageChange,
    pageTransitions = {},
    runtimePageHtml = null,
}) => {
    const iframeRef = useRef<HTMLIFrameElement | null>(null);
    const [selected, setSelected] = useState<SelectionPayload | null>(null);
    const [bridgeToken, setBridgeToken] = useState<string>('');
    const [activeFileName, setActiveFileName] = useState<string>('');
    const [exporting, setExporting] = useState(false);
    const [undoStack, setUndoStack] = useState<File[][]>([]);
    const [redoStack, setRedoStack] = useState<File[][]>([]);
    const [isUploadingImage, setIsUploadingImage] = useState(false);
    const [uploadError, setUploadError] = useState<string | null>(null);
    const imageInputRef = useRef<HTMLInputElement | null>(null);
    const lastIframeHtmlRef = useRef<string>('');
    const [activePageName, setActivePageName] = useState<string>('');
    const [pageTransitionPhase, setPageTransitionPhase] = useState<'idle' | 'enter-from' | 'enter-to'>('idle');
    const [frameHtml, setFrameHtml] = useState<string>('');
    const [frameNonce, setFrameNonce] = useState(0);
    const [showExportMenu, setShowExportMenu] = useState(false);
    const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');
    const [figmaCopyStatus, setFigmaCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');
    const exportMenuRef = useRef<HTMLDivElement | null>(null);
    const copyTimerRef = useRef<number | null>(null);
    const figmaCopyTimerRef = useRef<number | null>(null);
    const [previewZoom, setPreviewZoom] = useState<number>(() => {
        if (typeof window === 'undefined') return 1;
        const stored = window.localStorage.getItem(PREVIEW_ZOOM_STORAGE_KEY);
        const parsed = stored ? Number(stored) : NaN;
        return clampPreviewZoom(parsed);
    });
    const [showZoomMenu, setShowZoomMenu] = useState(false);
    const zoomMenuRef = useRef<HTMLDivElement | null>(null);
    const [deviceViewport, setDeviceViewport] = useState<DeviceViewport>('desktop');
    const previewContainerRef = useRef<HTMLDivElement | null>(null);
    const [previewViewportEl, setPreviewViewportEl] = useState<HTMLDivElement | null>(null);
    const [codePreviewViewportEl, setCodePreviewViewportEl] = useState<HTMLDivElement | null>(null);
    const [deviceScale, setDeviceScale] = useState(1);
    const [showLayers, setShowLayers] = useState(false);
    const [layersTree, setLayersTree] = useState<LayerNode | null>(null);
    const [showSnippets, setShowSnippets] = useState(false);
    const [activeTool, setActiveTool] = useState<'fonts' | 'colors' | 'assets' | null>(null);
    const [pinnedSelectionTools, setPinnedSelectionTools] = useState<Array<'fonts' | 'colors' | 'assets'>>([]);
    const pinnedSelectionToolsSet = useMemo(() => new Set(pinnedSelectionTools), [pinnedSelectionTools]);
    const [, forceSelectionToolsRerender] = useState(0);
    const [fontsReport, setFontsReport] = useState<FontsReport | null>(null);
    const [colorsReport, setColorsReport] = useState<ColorsReport | null>(null);
    const [snippetQuery, setSnippetQuery] = useState('');
    const [activeSnippetId, setActiveSnippetId] = useState<string>('');
    const [snippetCopyStatus, setSnippetCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');
    const [snippetClassCopyStatus, setSnippetClassCopyStatus] = useState<'idle' | 'copied' | 'error'>('idle');
    const [snippetInsertStatus, setSnippetInsertStatus] = useState<'idle' | 'inserted' | 'error'>('idle');
    const snippetCopyTimerRef = useRef<number | null>(null);
    const snippetClassCopyTimerRef = useRef<number | null>(null);
    const snippetInsertTimerRef = useRef<number | null>(null);
    const codeHighlightTimerRef = useRef<number | null>(null);
    const [codeHighlightLine, setCodeHighlightLine] = useState<number>(0);
    const [codeScrollTarget, setCodeScrollTarget] = useState<{ fileName: string; line: number } | null>(null);
    const [codeDraft, setCodeDraft] = useState('');
    const codeSaveTimerRef = useRef<number | null>(null);
    const [snippetDrafts, setSnippetDrafts] = useState<Record<string, string>>({});
    const codeSplitRef = useRef<HTMLDivElement | null>(null);
    const codeDividerRef = useRef<HTMLDivElement | null>(null);
    const codePreviewPaneRef = useRef<HTMLDivElement | null>(null);
    const designPanelRef = useRef<HTMLDivElement | null>(null);
    const lastSelectedElementScreenRectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null);
    const pendingSelectedElementScreenRectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null);
    const [designPanelPos, setDesignPanelPos] = useState<{ x: number; y: number } | null>(null);
    const [designPanelDefaultPos, setDesignPanelDefaultPos] = useState<{ x: number; y: number } | null>(null);
    const [isDesignPanelDocked, setIsDesignPanelDocked] = useState(true);
    const [isDraggingDesignPanel, setIsDraggingDesignPanel] = useState(false);
    const designDragRef = useRef<{
        startX: number;
        startY: number;
        originX: number;
        originY: number;
        width: number;
        height: number;
        moved?: boolean;
    } | null>(null);
    const selectionPanelRef = useRef<HTMLDivElement | null>(null);
    const [selectionPanelPos, setSelectionPanelPos] = useState<{ x: number; y: number } | null>(null);
    const [selectionPanelDefaultPos, setSelectionPanelDefaultPos] = useState<{ x: number; y: number } | null>(null);
    const [isDraggingSelectionPanel, setIsDraggingSelectionPanel] = useState(false);
    const selectionDragRef = useRef<{
        tool: 'fonts' | 'colors' | 'assets';
        startX: number;
        startY: number;
        originX: number;
        originY: number;
        width: number;
        height: number;
        moved?: boolean;
    } | null>(null);
    const fontsToolButtonRef = useRef<HTMLButtonElement | null>(null);
    const colorsToolButtonRef = useRef<HTMLButtonElement | null>(null);
    const assetsToolButtonRef = useRef<HTMLButtonElement | null>(null);
    const pinnedSelectionPanelRefs = useRef<Record<'fonts' | 'colors' | 'assets', HTMLDivElement | null>>({
        fonts: null,
        colors: null,
        assets: null,
    });
    const selectionToolPanelStateRef = useRef<
        Record<'fonts' | 'colors' | 'assets', { pos: { x: number; y: number } | null; defaultPos: { x: number; y: number } | null; docked: boolean }>
    >({
        fonts: { pos: null, defaultPos: null, docked: true },
        colors: { pos: null, defaultPos: null, docked: true },
        assets: { pos: null, defaultPos: null, docked: true },
    });
    const [codePreviewWidth, setCodePreviewWidth] = useState<number>(() => {
        if (typeof window === 'undefined') return 360;
        const stored = window.localStorage.getItem('aether:codePreviewWidth');
        const parsed = stored ? Number(stored) : NaN;
        return Number.isFinite(parsed) && parsed > 0 ? parsed : 360;
    });
    const codePreviewWidthLiveRef = useRef<number>(codePreviewWidth);
    const [isCodeSplitHorizontal, setIsCodeSplitHorizontal] = useState(true);
    const codeIsResizingRef = useRef(false);
    const codeResizeStartRef = useRef<{ startX: number; startWidth: number; containerWidth: number } | null>(null);
    const codeResizePointerIdRef = useRef<number | null>(null);
    const codeResizeRafRef = useRef<number | null>(null);
    const [isResizingCodeSplit, setIsResizingCodeSplit] = useState(false);
    const [outerHtmlPayload, setOuterHtmlPayload] = useState<{ id: string; html: string } | null>(null);
    const [isOuterHtmlLoading, setIsOuterHtmlLoading] = useState(false);
    const pageTransitionTimerRef = useRef<number | null>(null);
    const iframeLoadSpanRef = useRef<PerfSpanHandle | null>(null);

    const primaryHtmlFile = useMemo(() => findPrimaryHtml(files), [files]);
    const primaryHtmlName = primaryHtmlFile?.name || 'index.html';

    const isCodeView = viewMode === 'code';
    const isDesignView = viewMode === 'design';
    const isPreviewView = viewMode === 'preview';
    const selectedId = selected?.id;
    const hasPinnedSelectionTools = pinnedSelectionTools.length > 0;
    const hasAnySelectionToolOpen = Boolean(activeTool) || hasPinnedSelectionTools;

    const focusPinnedSelectionTool = useCallback((tool: 'fonts' | 'colors' | 'assets') => {
        setPinnedSelectionTools((prev) => {
            if (!prev.includes(tool)) return prev;
            if (prev[prev.length - 1] === tool) return prev;
            return [...prev.filter((t) => t !== tool), tool];
        });
    }, []);

    const togglePinnedSelectionTool = useCallback((tool: 'fonts' | 'colors' | 'assets') => {
        if (pinnedSelectionToolsSet.has(tool)) {
            setPinnedSelectionTools((prev) => prev.filter((t) => t !== tool));
            setActiveTool(tool);
            return;
        }

        const panelRect = selectionPanelRef.current?.getBoundingClientRect() ?? null;
        const fallbackPos = panelRect ? { x: panelRect.left, y: panelRect.top } : null;
        const currentPos =
            tool === activeTool
                ? (selectionPanelPos ?? selectionPanelDefaultPos ?? fallbackPos)
                : (selectionToolPanelStateRef.current[tool].pos ?? selectionToolPanelStateRef.current[tool].defaultPos ?? fallbackPos);

        if (currentPos) {
            selectionToolPanelStateRef.current[tool].pos = currentPos;
            selectionToolPanelStateRef.current[tool].docked = false;
        }

        setPinnedSelectionTools((prev) => [...prev.filter((t) => t !== tool), tool]);
        if (tool === activeTool) setActiveTool(null);
        forceSelectionToolsRerender((prev) => prev + 1);
    }, [activeTool, pinnedSelectionToolsSet, selectionPanelDefaultPos, selectionPanelPos]);

    useEffect(() => {
        // Close the Design popup when switching modes/tools.
        if (!isDesignView || activeTool) {
            setSelected(null);
        }
    }, [activeTool, isDesignView]);

    useEffect(() => {
        if (!activeTool) return;

        const onClickOutside = (event: MouseEvent) => {
            const target = event.target as HTMLElement | null;
            if (!target) return;
            if (selectionPanelRef.current?.contains(target)) return;
            for (const tool of pinnedSelectionTools) {
                if (pinnedSelectionPanelRefs.current[tool]?.contains(target)) return;
            }
            if (target.closest('[data-selection-tool-trigger="true"]')) return;
            if (target.closest('[data-aether-floating-panel="true"]')) return;
            setActiveTool(null);
        };

        window.addEventListener('mousedown', onClickOutside);
        return () => window.removeEventListener('mousedown', onClickOutside);
    }, [activeTool, pinnedSelectionTools]);

    useEffect(() => {
        if (isDesignView) return;
        setShowLayers(false);
        setLayersTree(null);
    }, [isDesignView]);

    const previewViewportSize = useElementSize(previewViewportEl);
    const codePreviewViewportSize = useElementSize(codePreviewViewportEl);

    const editable = Boolean(onFilesChange) && !previewingVersion;
    const canAdminUploadImages = useMemo(() => isAdminEmailClient(user?.email), [user?.email]);
    const canUploadImages = Boolean(user) && canAdminUploadImages && editable && Boolean(projectId);

    const normalizedFiles = useMemo(() => {
        const mapped = files.map((f) => ({
            ...f,
            name: f.name.startsWith('./') ? f.name.slice(2) : (f.name.startsWith('/') ? f.name.slice(1) : f.name),
        }));
        mapped.sort((a, b) => a.name.localeCompare(b.name));
        return mapped;
    }, [files]);

    useEffect(() => {
        setBridgeToken(generateBridgeToken());
    }, [projectId]);

    const postCommand = useCallback((command: string, payload: Record<string, unknown> = {}) => {
        const frame = iframeRef.current;
        if (!frame?.contentWindow) return;
        const message = {
            source: BRIDGE_SOURCE,
            token: bridgeToken,
            type: 'command',
            command,
            payload,
        };
        try {
            // Design/code preview runs in a sandboxed srcDoc iframe (opaque origin).
            // Commands must target "*" to reach that frame reliably.
            frame.contentWindow.postMessage(message, '*');
        } catch {
            // noop
        }
    }, [bridgeToken]);

    const refreshFontsReport = useCallback(() => {
        postCommand('getFontsReport', {});
    }, [postCommand]);

    const refreshColorsReport = useCallback(() => {
        postCommand('getColorsReport', {});
    }, [postCommand]);

    const handlePreviewContainerRef = useCallback((node: HTMLDivElement | null) => {
        previewContainerRef.current = node;
        setPreviewViewportEl(node);
    }, []);

    const htmlPages = useMemo(() => {
        return normalizedFiles
            .filter((file) => file.name.toLowerCase().endsWith('.html'))
            .map((file) => file.name);
    }, [normalizedFiles]);

    useEffect(() => {
        setSelected(null);
        setUndoStack([]);
        setRedoStack([]);
        setUploadError(null);
        setActiveTool(null);
        setFontsReport(null);
        setColorsReport(null);
        setActivePageName('');
        setFrameHtml('');
        lastIframeHtmlRef.current = '';
        setShowLayers(false);
        setLayersTree(null);
        setOuterHtmlPayload(null);
        setIsOuterHtmlLoading(false);
    }, [projectId]);

    useEffect(() => {
        if (activePageName) return;
        if (htmlPages.length === 0) return;
        const indexName = htmlPages.find((name) => name.toLowerCase() === 'index.html');
        setActivePageName(indexName || htmlPages[0]);
    }, [activePageName, htmlPages]);

    useEffect(() => {
        if (!controlledPageName) return;
        if (!htmlPages.includes(controlledPageName)) return;
        if (activePageName === controlledPageName) return;
        lastIframeHtmlRef.current = '';
        setActivePageName(controlledPageName);
    }, [activePageName, controlledPageName, htmlPages]);

    useEffect(() => {
        setOuterHtmlPayload(null);
        setIsOuterHtmlLoading(false);

        if (!activePageName) return;
        if (htmlPages.length === 0) return;
        if (htmlPages.includes(activePageName)) return;
        const indexName = htmlPages.find((name) => name.toLowerCase() === 'index.html');
        setSelected(null);
        setUndoStack([]);
        setRedoStack([]);
        setUploadError(null);
        lastIframeHtmlRef.current = '';
        setActivePageName(indexName || htmlPages[0]);
    }, [activePageName, htmlPages]);

    const currentPageName = activePageName || primaryHtmlName || 'index.html';
    useEffect(() => {
        if (!onActivePageChange) return;
        onActivePageChange(currentPageName);
    }, [currentPageName, onActivePageChange]);
    const currentPageTransition = pageTransitions[currentPageName] || {
        type: 'Instant',
        duration: '300',
        easing: 'Ease In Out',
        distance: '12',
    };
    const resolvedTransitionType = useMemo(
        () => parseTransitionType(currentPageTransition.type),
        [currentPageTransition.type]
    );
    const transitionDurationMs = useMemo(
        () => parseNonNegativeInt(currentPageTransition.duration, 300),
        [currentPageTransition.duration]
    );
    const transitionDistancePx = useMemo(
        () => parseNonNegativeInt(currentPageTransition.distance, 12),
        [currentPageTransition.distance]
    );
    const transitionEasingCss = useMemo(
        () => toCssEasing(currentPageTransition.easing),
        [currentPageTransition.easing]
    );
    const pageTransitionWrapperStyle = useMemo(() => {
        const duration = transitionDurationMs;
        const baseStart = getTransitionStartStyle(resolvedTransitionType, transitionDistancePx);
        const shouldAnimate = resolvedTransitionType.base !== 'instant' && pageTransitionPhase !== 'idle' && duration > 0;
        const style: React.CSSProperties = {
            width: '100%',
            height: '100%',
            willChange: shouldAnimate ? 'opacity, transform, filter, clip-path' : undefined,
        };
        if (pageTransitionPhase === 'enter-from') {
            Object.assign(style, baseStart);
        } else if (pageTransitionPhase === 'enter-to') {
            style.opacity = 1;
            style.transform = 'translateX(0) translateY(0) scale(1)';
            style.filter = 'blur(0)';
            style.clipPath = 'inset(0 0 0 0)';
            style.transition = `opacity ${duration}ms ${transitionEasingCss}, transform ${duration}ms ${transitionEasingCss}, filter ${duration}ms ${transitionEasingCss}, clip-path ${duration}ms ${transitionEasingCss}`;
        }
        return style;
    }, [pageTransitionPhase, resolvedTransitionType, transitionDistancePx, transitionDurationMs, transitionEasingCss]);

    useEffect(() => {
        if (pageTransitionTimerRef.current != null) {
            window.clearTimeout(pageTransitionTimerRef.current);
            pageTransitionTimerRef.current = null;
        }

        if (resolvedTransitionType.base === 'instant' || transitionDurationMs <= 0) {
            setPageTransitionPhase('idle');
            return;
        }

        setPageTransitionPhase('enter-from');
        const frameId = window.requestAnimationFrame(() => {
            setPageTransitionPhase('enter-to');
        });
        pageTransitionTimerRef.current = window.setTimeout(() => {
            setPageTransitionPhase('idle');
            pageTransitionTimerRef.current = null;
        }, transitionDurationMs + 34);

        return () => {
            window.cancelAnimationFrame(frameId);
            if (pageTransitionTimerRef.current != null) {
                window.clearTimeout(pageTransitionTimerRef.current);
                pageTransitionTimerRef.current = null;
            }
        };
    }, [currentPageName, projectId, resolvedTransitionType.base, transitionDurationMs]);

    const iframeKey = useMemo(() => {
        return `${projectId ?? 'project'}:${currentPageName}:${viewMode}:${frameNonce}`;
    }, [currentPageName, frameNonce, projectId, viewMode]);

    useEffect(() => {
        iframeLoadSpanRef.current?.end({ status: 'replaced' });
        iframeLoadSpanRef.current = startPerfSpan('preview_iframe_load', {
            projectId: projectId ?? null,
            page: currentPageName,
            mode: viewMode,
        });
    }, [currentPageName, iframeKey, projectId, viewMode]);

    useEffect(() => {
        return () => {
            iframeLoadSpanRef.current?.end({ status: 'unmount' });
            iframeLoadSpanRef.current = null;
        };
    }, []);

    const handleIframeLoad = useCallback(() => {
        iframeLoadSpanRef.current?.end({ status: 'loaded' });
        iframeLoadSpanRef.current = null;
    }, []);

    useEffect(() => {
        setShowLayers(false);
        setLayersTree(null);
        setOuterHtmlPayload(null);
        setIsOuterHtmlLoading(false);
    }, [currentPageName]);

    useEffect(() => {
        setUndoStack([]);
        setRedoStack([]);
    }, [historyResetKey]);

    const currentPageHtml = useMemo(() => {
        const match = normalizedFiles.find((file) => file.name === currentPageName);
        return match?.content ?? '';
    }, [currentPageName, normalizedFiles]);

    useEffect(() => {
        const nextHtml = runtimePageHtml || currentPageHtml || previewCode || '';
        if (isDesignView && nextHtml === lastIframeHtmlRef.current) return;
        setFrameHtml(nextHtml);
    }, [currentPageHtml, isDesignView, previewCode, projectId, runtimePageHtml]);

    useEffect(() => {
        setFrameNonce((prev) => prev + 1);
    }, [currentPageName, projectId, frameHtml]);

    const srcDoc = useMemo(() => {
        const shouldUseBridge = Boolean(bridgeToken) && (isDesignView || isCodeView || hasAnySelectionToolOpen);
        if (!shouldUseBridge) {
            const inlined = inlineProjectAssetsForSrcDoc(frameHtml || '', normalizedFiles, currentPageName, PREVIEW_PIPELINE_CONFIG);
            return injectPreviewRuntime(inlined, PREVIEW_PIPELINE_CONFIG);
        }

        const bridgeScript = createDesignBridgeScript({
            bridgeSource: BRIDGE_SOURCE,
            idAttr: ID_ATTR,
            selectedAttr: SELECTED_ATTR,
            hoverAttr: HOVER_ATTR,
            authToken: bridgeToken,
        });
        const pipelineConfig: PreviewPipelineConfig = { ...PREVIEW_PIPELINE_CONFIG, bridgeScript };
        const source = frameHtml || '';
        const annotated = (isDesignView || isCodeView || hasAnySelectionToolOpen)
            ? annotateHtmlForCodeMapping(source, pipelineConfig)
            : source;
        const inlined = inlineProjectAssetsForSrcDoc(annotated, normalizedFiles, currentPageName, pipelineConfig);
        return (isDesignView || isCodeView || hasAnySelectionToolOpen)
            ? injectDesignBridge(inlined, pipelineConfig)
            : injectPreviewRuntime(inlined, pipelineConfig);
    }, [bridgeToken, currentPageName, frameHtml, hasAnySelectionToolOpen, isCodeView, isDesignView, normalizedFiles]);

    useEffect(() => {
        if (!isDesignView) return;
        if (!showLayers) return;
        if (!iframeRef.current?.contentWindow) return;
        postCommand('getLayers', {});
    }, [isDesignView, postCommand, showLayers, srcDoc]);

    const deviceDimensions = useMemo(() => {
        switch (deviceViewport) {
            case 'mobile':
                return { width: 390, height: 844 };
            case 'tablet':
                return { width: 820, height: 1180 };
            default:
                return { width: 0, height: 0 };
        }
    }, [deviceViewport]);

    useEffect(() => {
        if (deviceViewport === 'desktop') {
            setDeviceScale(1);
            return;
        }

        const container = previewViewportEl;
        if (!container) return;

        const { width: frameWidth, height: frameHeight } = deviceDimensions;
        if (!frameWidth || !frameHeight) return;

        const compute = () => {
            const rect = container.getBoundingClientRect();
            const nextScale = Math.min(rect.width / frameWidth, rect.height / frameHeight, 1);
            setDeviceScale(Number.isFinite(nextScale) && nextScale > 0 ? nextScale : 1);
        };

        compute();
        const observer = new ResizeObserver(() => compute());
        observer.observe(container);
        return () => observer.disconnect();
    }, [deviceDimensions, deviceViewport, previewViewportEl]);

    useEffect(() => {
        if (!isCodeView) return;
        if (!activeFileName && normalizedFiles.length > 0) {
            setActiveFileName(primaryHtmlFile?.name || normalizedFiles[0].name);
            return;
        }

        if (!currentPageName) return;
        if (activeFileName === currentPageName) return;
        setActiveFileName(currentPageName);
    }, [activeFileName, currentPageName, isCodeView, normalizedFiles, primaryHtmlFile]);

    const activeFile = useMemo(() => {
        if (!activeFileName) return null;
        return normalizedFiles.find((file) => file.name === activeFileName) || null;
    }, [activeFileName, normalizedFiles]);

    const codeDisplayContent = useMemo(() => {
        return activeFile?.content ?? '';
    }, [activeFile?.content]);

    useEffect(() => {
        if (!isCodeView) return;
        setCodeDraft(codeDisplayContent);
    }, [activeFileName, codeDisplayContent, isCodeView]);

    const handleCodeDraftChange = useCallback((next: string) => {
        setCodeDraft(next);
        if (!editable || !onFilesChange) return;
        if (!activeFileName) return;

        if (codeSaveTimerRef.current) window.clearTimeout(codeSaveTimerRef.current);
        codeSaveTimerRef.current = window.setTimeout(() => {
            setUndoStack((prev) => [...prev, files.map((file) => ({ ...file }))]);
            setRedoStack([]);
            onFilesChange(setFileContent(files, activeFileName, next, fileTypeForFileName(activeFileName)));
        }, 400);
    }, [activeFileName, editable, files, onFilesChange]);

    useEffect(() => {
        if (!isCodeView) {
            setCodeScrollTarget(null);
            setCodeHighlightLine(0);
            return;
        }
        if (!selected?.id) return;

        const file = normalizedFiles.find((f) => f.name === currentPageName);
        if (!file?.content) return;
        const annotated = annotateHtmlForCodeMapping(file.content, PREVIEW_PIPELINE_CONFIG);
        const idMatch = new RegExp(`${escapeRegExp(ID_ATTR)}\\s*=\\s*(['"])${escapeRegExp(selected.id)}\\1`, 'i').exec(annotated);
        if (!idMatch || idMatch.index == null) return;
        const tagStartIndex = startTagIndexForAttributeIndex(annotated, idMatch.index);
        const line = lineNumberForIndex(annotated, tagStartIndex);
        setCodeScrollTarget({ fileName: currentPageName, line });
        setCodeHighlightLine(line);
        if (codeHighlightTimerRef.current) window.clearTimeout(codeHighlightTimerRef.current);
        codeHighlightTimerRef.current = window.setTimeout(() => setCodeHighlightLine(0), 1600);
    }, [currentPageName, htmlPages, isCodeView, normalizedFiles, selected?.id]);

    useEffect(() => {
        if (!isCodeView) return;
        if (!codeScrollTarget) return;
        if (activeFileName === codeScrollTarget.fileName) return;
        setActiveFileName(codeScrollTarget.fileName);
    }, [activeFileName, codeScrollTarget, isCodeView]);

    useEffect(() => {
        const onClickOutside = (event: MouseEvent) => {
            const target = event.target as Node;
            if (showExportMenu && exportMenuRef.current?.contains(target)) return;
            if (showZoomMenu && zoomMenuRef.current?.contains(target)) return;
            if (showExportMenu) setShowExportMenu(false);
            if (showZoomMenu) setShowZoomMenu(false);
        };
        window.addEventListener('mousedown', onClickOutside);
        return () => window.removeEventListener('mousedown', onClickOutside);
    }, [showExportMenu, showZoomMenu]);

    useEffect(() => {
        window.localStorage.setItem(PREVIEW_ZOOM_STORAGE_KEY, String(previewZoom));
    }, [previewZoom]);

    const previewZoomStyle = useMemo(() => {
        const zoom = clampPreviewZoom(previewZoom);
        const inverse = 100 / zoom;
        return {
            width: `${inverse}%`,
            height: `${inverse}%`,
            transform: `scale(${zoom})`,
            transformOrigin: 'top left',
        } satisfies React.CSSProperties;
    }, [previewZoom]);

    const clampDesignPanelPos = useCallback((x: number, y: number, width: number, height: number) => {
        const padding = 16;
        const maxX = Math.max(padding, window.innerWidth - width - padding);
        const maxY = Math.max(padding, window.innerHeight - height - padding);
        return {
            x: Math.min(Math.max(padding, x), maxX),
            y: Math.min(Math.max(padding, y), maxY),
        };
    }, []);

    const computeDockedDesignPanelPos = useCallback((
        elementRect: { left: number; top: number; width: number; height: number },
        panelWidth: number,
        panelHeight: number
    ) => {
        const offset = 12;
        const padding = 16;

        const preferRight = elementRect.left + elementRect.width + offset;
        const preferLeft = elementRect.left - panelWidth - offset;
        const hasRoomRight = preferRight + panelWidth + padding <= window.innerWidth;
        const hasRoomLeft = preferLeft >= padding;

        const x = hasRoomRight ? preferRight : hasRoomLeft ? preferLeft : preferRight;
        const y = elementRect.top;

        return clampDesignPanelPos(x, y, panelWidth, panelHeight);
    }, [clampDesignPanelPos]);

    useEffect(() => {
        if (!isDesignView) return;
        if (activeTool) return;
        if (!selectedId) return;
        const updateDefault = () => {
            const panel = designPanelRef.current;
            if (!panel) return;
            const rect = panel.getBoundingClientRect();
            const padding = 16;
            if (isDesignPanelDocked && selectedId) {
                postCommand('getElementRect', { id: selectedId });
            }

            const fallbackDefault = {
                x: Math.max(padding, window.innerWidth - rect.width - padding),
                y: Math.max(padding, 80),
            };

            const anchor = lastSelectedElementScreenRectRef.current;
            const nextDefault =
                isDesignPanelDocked && anchor
                    ? computeDockedDesignPanelPos(anchor, rect.width, rect.height)
                    : fallbackDefault;
            setDesignPanelDefaultPos(nextDefault);
            setDesignPanelPos((prev) => {
                if (!prev || isDesignPanelDocked) return nextDefault;
                return clampDesignPanelPos(prev.x, prev.y, rect.width, rect.height);
            });
        };
        updateDefault();
        window.addEventListener('resize', updateDefault);
        return () => window.removeEventListener('resize', updateDefault);
    }, [activeTool, clampDesignPanelPos, computeDockedDesignPanelPos, isDesignPanelDocked, isDesignView, postCommand, selectedId]);

    useEffect(() => {
        if (!isDesignView) return;
        if (activeTool) return;
        if (!selectedId) return;
        const panel = designPanelRef.current;
        if (!panel) return;
        const observer = new ResizeObserver(() => {
            const rect = panel.getBoundingClientRect();
            const padding = 16;
            const fallbackDefault = {
                x: Math.max(padding, window.innerWidth - rect.width - padding),
                y: Math.max(padding, 80),
            };
            const anchor = lastSelectedElementScreenRectRef.current;
            const nextDefault =
                isDesignPanelDocked && anchor
                    ? computeDockedDesignPanelPos(anchor, rect.width, rect.height)
                    : fallbackDefault;
            setDesignPanelDefaultPos(nextDefault);
            setDesignPanelPos((prev) => {
                // Preserve current panel location when content-driven size changes
                // (e.g. switching Edit/Prompt to Code mode) and only clamp it to viewport.
                if (!prev) return nextDefault;
                return clampDesignPanelPos(prev.x, prev.y, rect.width, rect.height);
            });
        });
        observer.observe(panel);
        return () => observer.disconnect();
    }, [activeTool, clampDesignPanelPos, computeDockedDesignPanelPos, isDesignPanelDocked, isDesignView, selectedId]);

    useEffect(() => {
        if (!isDesignView) return;
        if (activeTool) return;
        if (!selectedId) return;
        const panel = designPanelRef.current;
        const pending = pendingSelectedElementScreenRectRef.current;
        if (!panel || !pending) return;

        const rect = panel.getBoundingClientRect();
        const next = computeDockedDesignPanelPos(pending, rect.width, rect.height);
        lastSelectedElementScreenRectRef.current = pending;
        pendingSelectedElementScreenRectRef.current = null;
        setDesignPanelDefaultPos(next);
        setDesignPanelPos(next);
    }, [activeTool, computeDockedDesignPanelPos, isDesignView, selectedId]);

    useEffect(() => {
        if (!activeTool) return;
        const state = selectionToolPanelStateRef.current[activeTool];
        setSelectionPanelDefaultPos(state.defaultPos);
        setSelectionPanelPos(state.docked ? null : state.pos);
        const updateDefault = () => {
            const panel = selectionPanelRef.current;
            if (!panel) return;
            const rect = panel.getBoundingClientRect();
            const padding = 16;
            const trigger =
                activeTool === 'fonts'
                    ? fontsToolButtonRef.current
                    : activeTool === 'colors'
                        ? colorsToolButtonRef.current
                        : assetsToolButtonRef.current;
            const triggerRect = trigger?.getBoundingClientRect() ?? null;
            const offset = 10;
            const nextDefault = clampDesignPanelPos(
                triggerRect ? triggerRect.left : Math.max(padding, window.innerWidth - rect.width - padding),
                triggerRect ? triggerRect.bottom + offset : Math.max(padding, 80),
                rect.width,
                rect.height
            );

            const toolState = selectionToolPanelStateRef.current[activeTool];
            toolState.defaultPos = nextDefault;
            setSelectionPanelDefaultPos(nextDefault);
            setSelectionPanelPos((prev) => {
                const current = prev ?? toolState.pos;
                if (toolState.docked || !current) {
                    toolState.pos = nextDefault;
                    return nextDefault;
                }
                const clamped = clampDesignPanelPos(current.x, current.y, rect.width, rect.height);
                toolState.pos = clamped;
                return clamped;
            });
        };
        updateDefault();
        window.addEventListener('resize', updateDefault);
        return () => window.removeEventListener('resize', updateDefault);
    }, [activeTool, clampDesignPanelPos]);

    useEffect(() => {
        if (!activeTool) return;
        const panel = selectionPanelRef.current;
        if (!panel) return;
        const observer = new ResizeObserver(() => {
            const rect = panel.getBoundingClientRect();
            const padding = 16;
            const trigger =
                activeTool === 'fonts'
                    ? fontsToolButtonRef.current
                    : activeTool === 'colors'
                        ? colorsToolButtonRef.current
                        : assetsToolButtonRef.current;
            const triggerRect = trigger?.getBoundingClientRect() ?? null;
            const offset = 10;
            const nextDefault = clampDesignPanelPos(
                triggerRect ? triggerRect.left : Math.max(padding, window.innerWidth - rect.width - padding),
                triggerRect ? triggerRect.bottom + offset : Math.max(padding, 80),
                rect.width,
                rect.height
            );

            const toolState = selectionToolPanelStateRef.current[activeTool];
            toolState.defaultPos = nextDefault;
            setSelectionPanelDefaultPos(nextDefault);
            setSelectionPanelPos((prev) => {
                const current = prev ?? toolState.pos;
                if (toolState.docked || !current) {
                    toolState.pos = nextDefault;
                    return nextDefault;
                }
                const clamped = clampDesignPanelPos(current.x, current.y, rect.width, rect.height);
                toolState.pos = clamped;
                return clamped;
            });
        });
        observer.observe(panel);
        return () => observer.disconnect();
    }, [activeTool, clampDesignPanelPos]);

    useEffect(() => {
        if (!isDraggingDesignPanel) return;
        const onMove = (event: PointerEvent) => {
            const drag = designDragRef.current;
            const panel = designPanelRef.current;
            if (!drag || !panel) return;
            const dx = event.clientX - drag.startX;
            const dy = event.clientY - drag.startY;
            if (!drag.moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
                drag.moved = true;
                setIsDesignPanelDocked(false);
            }
            const next = clampDesignPanelPos(
                drag.originX + dx,
                drag.originY + dy,
                drag.width,
                drag.height
            );
            setDesignPanelPos(next);
        };
        const onUp = () => {
            setIsDraggingDesignPanel(false);
            designDragRef.current = null;
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        return () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
    }, [clampDesignPanelPos, isDraggingDesignPanel]);

    useEffect(() => {
        if (!isDraggingSelectionPanel) return;
        const onMove = (event: PointerEvent) => {
            const drag = selectionDragRef.current;
            const panel = drag?.tool === activeTool ? selectionPanelRef.current : (drag ? pinnedSelectionPanelRefs.current[drag.tool] : null);
            if (!drag || !panel) return;
            const dx = event.clientX - drag.startX;
            const dy = event.clientY - drag.startY;
            if (!drag.moved && (Math.abs(dx) > 2 || Math.abs(dy) > 2)) {
                drag.moved = true;
                selectionToolPanelStateRef.current[drag.tool].docked = false;
            }
            const next = clampDesignPanelPos(
                drag.originX + dx,
                drag.originY + dy,
                drag.width,
                drag.height
            );
            if (drag.tool === activeTool) {
                setSelectionPanelPos(next);
            } else {
                forceSelectionToolsRerender((prev) => prev + 1);
            }
            selectionToolPanelStateRef.current[drag.tool].pos = next;
        };
        const onUp = () => {
            setIsDraggingSelectionPanel(false);
            selectionDragRef.current = null;
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        return () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
        };
    }, [activeTool, clampDesignPanelPos, forceSelectionToolsRerender, isDraggingSelectionPanel]);

    useEffect(() => {
        if (!hasPinnedSelectionTools) return;
        const clampPinned = () => {
            let changed = false;
            for (const tool of pinnedSelectionTools) {
                const panel = pinnedSelectionPanelRefs.current[tool];
                if (!panel) continue;
                const rect = panel.getBoundingClientRect();
                const state = selectionToolPanelStateRef.current[tool];
                const origin = state.pos ?? state.defaultPos ?? { x: rect.left, y: rect.top };
                const clamped = clampDesignPanelPos(origin.x, origin.y, rect.width, rect.height);
                if (!state.pos || clamped.x !== origin.x || clamped.y !== origin.y) {
                    state.pos = clamped;
                    changed = true;
                }
            }
            if (changed) forceSelectionToolsRerender((prev) => prev + 1);
        };

        clampPinned();
        window.addEventListener('resize', clampPinned);
        return () => window.removeEventListener('resize', clampPinned);
    }, [clampDesignPanelPos, forceSelectionToolsRerender, hasPinnedSelectionTools, pinnedSelectionTools]);

    const viewportBaseSize = useMemo(() => {
        if (isCodeView) return codePreviewViewportSize;
        if (deviceViewport === 'desktop') return previewViewportSize;
        return deviceDimensions;
    }, [codePreviewViewportSize, deviceDimensions, deviceViewport, isCodeView, previewViewportSize]);

    const viewportLabel = useMemo(() => {
        const zoom = clampPreviewZoom(previewZoom);
        const width = viewportBaseSize.width;
        const height = viewportBaseSize.height;
        if (!width || !height) return '';
        return `${Math.round(width / zoom)}×${Math.round(height / zoom)}`;
    }, [previewZoom, viewportBaseSize.height, viewportBaseSize.width]);

    useEffect(() => {
        return () => {
            if (copyTimerRef.current) {
                window.clearTimeout(copyTimerRef.current);
                copyTimerRef.current = null;
            }
            if (figmaCopyTimerRef.current) {
                window.clearTimeout(figmaCopyTimerRef.current);
                figmaCopyTimerRef.current = null;
            }
            if (snippetCopyTimerRef.current) {
                window.clearTimeout(snippetCopyTimerRef.current);
                snippetCopyTimerRef.current = null;
            }
            if (snippetClassCopyTimerRef.current) {
                window.clearTimeout(snippetClassCopyTimerRef.current);
                snippetClassCopyTimerRef.current = null;
            }
            if (snippetInsertTimerRef.current) {
                window.clearTimeout(snippetInsertTimerRef.current);
                snippetInsertTimerRef.current = null;
            }
            if (codeHighlightTimerRef.current) {
                window.clearTimeout(codeHighlightTimerRef.current);
                codeHighlightTimerRef.current = null;
            }
            if (codeSaveTimerRef.current) {
                window.clearTimeout(codeSaveTimerRef.current);
                codeSaveTimerRef.current = null;
            }
            codeIsResizingRef.current = false;
        };
    }, []);

    useEffect(() => {
        if (!isCodeView) return;
        const container = codeSplitRef.current;
        if (!container) return;

        const compute = () => {
            const width = container.getBoundingClientRect().width;
            setIsCodeSplitHorizontal(width >= 1024);
        };

        compute();
        const observer = new ResizeObserver(() => compute());
        observer.observe(container);
        return () => observer.disconnect();
    }, [isCodeView]);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        window.localStorage.setItem('aether:codePreviewWidth', String(codePreviewWidth));
        codePreviewWidthLiveRef.current = codePreviewWidth;
    }, [codePreviewWidth]);

    useEffect(() => {
        const applyLiveWidth = (nextWidth: number) => {
            const next = Math.round(nextWidth);
            codePreviewWidthLiveRef.current = next;
            if (codeResizeRafRef.current) return;
            codeResizeRafRef.current = window.requestAnimationFrame(() => {
                codeResizeRafRef.current = null;
                if (codePreviewPaneRef.current) {
                    codePreviewPaneRef.current.style.width = `${codePreviewWidthLiveRef.current}px`;
                }
            });
        };

        const onMove = (event: PointerEvent) => {
            if (!codeIsResizingRef.current) return;
            const start = codeResizeStartRef.current;
            const container = codeSplitRef.current;
            if (!start || !container) return;
            if (codeResizePointerIdRef.current != null && event.pointerId !== codeResizePointerIdRef.current) return;

            const deltaX = event.clientX - start.startX;
            const minCodeWidth = 360;
            const minPreviewWidth = 280;
            const dividerWidth = 8;
            const containerWidth = container.getBoundingClientRect().width || start.containerWidth;
            const maxPreviewWidth = Math.max(minPreviewWidth, containerWidth - minCodeWidth - dividerWidth);
            const nextWidth = start.startWidth - deltaX;
            const clamped = Math.min(maxPreviewWidth, Math.max(minPreviewWidth, nextWidth));
            applyLiveWidth(clamped);
        };

        const endResize = () => {
            if (!codeIsResizingRef.current) return;
            codeIsResizingRef.current = false;
            codeResizeStartRef.current = null;
            if (codeResizePointerIdRef.current != null && codeDividerRef.current) {
                try {
                    codeDividerRef.current.releasePointerCapture(codeResizePointerIdRef.current);
                } catch {
                    // ignore
                }
            }
            codeResizePointerIdRef.current = null;
            document.body.style.cursor = '';
            document.body.style.userSelect = '';
            setIsResizingCodeSplit(false);
            if (codeResizeRafRef.current) {
                window.cancelAnimationFrame(codeResizeRafRef.current);
                codeResizeRafRef.current = null;
            }
            if (codePreviewPaneRef.current) {
                codePreviewPaneRef.current.style.width = '';
            }
            setCodePreviewWidth(codePreviewWidthLiveRef.current);
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', endResize);
        window.addEventListener('pointercancel', endResize);
        return () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', endResize);
            window.removeEventListener('pointercancel', endResize);
        };
    }, []);

    const handleStartResizeCodeSplit = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
        if (!isCodeSplitHorizontal) return;
        if (!codeSplitRef.current) return;
        event.preventDefault();
        event.stopPropagation();
        codeIsResizingRef.current = true;
        setIsResizingCodeSplit(true);
        codeResizePointerIdRef.current = event.pointerId;
        try {
            event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
            // ignore
        }
        codeResizeStartRef.current = {
            startX: event.clientX,
            startWidth: codePreviewWidth,
            containerWidth: codeSplitRef.current.getBoundingClientRect().width,
        };
        document.body.style.cursor = 'col-resize';
        document.body.style.userSelect = 'none';
    }, [codePreviewWidth, isCodeSplitHorizontal]);

    const snippets = useMemo((): CodeSnippet[] => {
        if (!showSnippets) return [] as CodeSnippet[];

        const base = (() => {
            try {
                return generateSnippets(normalizedFiles);
            } catch {
                return [] as CodeSnippet[];
            }
        })();

        // Badger-like: show effect/pattern snippets only (no section/block snippets).
        return base.filter((snippet) => snippet.source !== 'section' && !(snippet.tags || []).includes('section'));
    }, [normalizedFiles, showSnippets]);

    const filteredSnippets = useMemo(() => {
        const q = snippetQuery.trim().toLowerCase();
        if (!q) return snippets;
        return snippets.filter((snippet) => {
            const haystack = `${snippet.title} ${snippet.description} ${(snippet.tags || []).join(' ')}`.toLowerCase();
            return haystack.includes(q);
        });
    }, [snippetQuery, snippets]);

    const activeSnippet = useMemo(() => {
        if (!activeSnippetId) return filteredSnippets[0] || null;
        return filteredSnippets.find((s) => s.id === activeSnippetId) || filteredSnippets[0] || null;
    }, [activeSnippetId, filteredSnippets]);

    const activeSnippetCode = useMemo(() => {
        if (!activeSnippet?.id) return activeSnippet?.code || '';
        return snippetDrafts[activeSnippet.id] ?? activeSnippet.code ?? '';
    }, [activeSnippet?.code, activeSnippet?.id, snippetDrafts]);

    useEffect(() => {
        if (!showSnippets) return;
        if (!activeSnippet?.id) return;
        setSnippetDrafts((prev) => {
            if (prev[activeSnippet.id] != null) return prev;
            return { ...prev, [activeSnippet.id]: activeSnippet.code || '' };
        });
    }, [activeSnippet?.code, activeSnippet?.id, showSnippets]);

    useEffect(() => {
        if (!showSnippets) return;
        if (activeSnippetId) return;
        if (!filteredSnippets.length) return;
        setActiveSnippetId(filteredSnippets[0].id);
    }, [activeSnippetId, filteredSnippets, showSnippets]);

    useEffect(() => {
        if (!showSnippets) return;
        const handler = (event: KeyboardEvent) => {
            if (event.key === 'Escape') setShowSnippets(false);
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [showSnippets]);

    useEffect(() => {
        if (!isCodeView && showSnippets) {
            setShowSnippets(false);
        }
    }, [isCodeView, showSnippets]);

    const handleCopySnippet = useCallback(async () => {
        if (!activeSnippetCode?.trim()) return;
        try {
            await navigator.clipboard.writeText(activeSnippetCode);
            setSnippetCopyStatus('copied');
            if (snippetCopyTimerRef.current) window.clearTimeout(snippetCopyTimerRef.current);
            snippetCopyTimerRef.current = window.setTimeout(() => setSnippetCopyStatus('idle'), 1500);
        } catch {
            setSnippetCopyStatus('error');
            if (snippetCopyTimerRef.current) window.clearTimeout(snippetCopyTimerRef.current);
            snippetCopyTimerRef.current = window.setTimeout(() => setSnippetCopyStatus('idle'), 1500);
        }
    }, [activeSnippetCode]);

    const buildSnippetClassBlock = useCallback((snippet: CodeSnippet) => {
        if (snippet.kind !== 'css') return null;
        const raw = snippet.code.trim();
        if (!raw) return null;
        if (raw.includes('::-webkit-scrollbar')) return null;
        if (/@(-webkit-)?keyframes\b/i.test(raw)) return null;
        if (raw.trim().startsWith('@')) return null;

        const className = `snippet-${snippet.id}`.replace(/[^a-zA-Z0-9_-]/g, '-');
        const classSelector = `.${className}`;

        // Declarations-only snippet (Badger style): wrap into a reusable class.
        if (!raw.includes('{')) {
            const decls = raw
                .split('\n')
                .map((line) => line.trim())
                .filter(Boolean)
                .map((line) => (line.endsWith(';') ? line : `${line};`))
                .join('\n');

            if (!decls) return null;
            return { className, css: `${classSelector} {\n${decls}\n}` };
        }

        // Single rule block: replace the selector with a class selector.
        const open = raw.indexOf('{');
        if (open === -1) return null;
        let depth = 1;
        let close = -1;
        for (let i = open + 1; i < raw.length; i += 1) {
            if (raw[i] === '{') depth += 1;
            if (raw[i] === '}') {
                depth -= 1;
                if (depth === 0) {
                    close = i;
                    break;
                }
            }
        }
        if (close === -1) return null;

        const body = raw.slice(open + 1, close).trim();
        if (!body) return null;

        return { className, css: `${classSelector} {\n${body}\n}` };
    }, []);

    const handleCopySnippetAsClass = useCallback(async () => {
        if (!activeSnippet) return;
        const built = buildSnippetClassBlock({ ...activeSnippet, code: activeSnippetCode });
        if (!built?.css?.trim()) return;
        try {
            await navigator.clipboard.writeText(built.css);
            setSnippetClassCopyStatus('copied');
            if (snippetClassCopyTimerRef.current) window.clearTimeout(snippetClassCopyTimerRef.current);
            snippetClassCopyTimerRef.current = window.setTimeout(() => setSnippetClassCopyStatus('idle'), 1500);
        } catch {
            setSnippetClassCopyStatus('error');
            if (snippetClassCopyTimerRef.current) window.clearTimeout(snippetClassCopyTimerRef.current);
            snippetClassCopyTimerRef.current = window.setTimeout(() => setSnippetClassCopyStatus('idle'), 1500);
        }
    }, [activeSnippet, activeSnippetCode, buildSnippetClassBlock]);

    const snippetClassBlock = useMemo(() => {
        if (!activeSnippet) return null;
        return buildSnippetClassBlock({ ...activeSnippet, code: activeSnippetCode });
    }, [activeSnippet, activeSnippetCode, buildSnippetClassBlock]);

    const canCopySnippetAsClass = Boolean(snippetClassBlock?.css?.trim());
    const canInsertSnippet = editable
        && Boolean(activeSnippetCode?.trim())
        && (activeSnippet?.kind === 'css' || activeSnippet?.kind === 'js');

    const canApplySnippetToSelection = editable
        && isDesignView
        && Boolean(selected?.id)
        && Boolean(snippetClassBlock?.css?.trim())
        && Boolean(snippetClassBlock?.className);

    const handleInsertSnippet = useCallback(() => {
        if (!editable || !onFilesChange || !activeSnippet) return;
        if (activeSnippet.kind !== 'css' && activeSnippet.kind !== 'js') return;

        const page = currentPageName;
        const trimmed = activeSnippetCode?.trim() || '';
        if (!trimmed) return;

        try {
            setUndoStack((prev) => [...prev, files.map((file) => ({ ...file }))]);
            setRedoStack([]);

            const built = activeSnippet.kind === 'css' ? buildSnippetClassBlock({ ...activeSnippet, code: activeSnippetCode }) : null;
            const insertion = activeSnippet.kind === 'css'
                ? (built?.css?.trim() || trimmed)
                : trimmed;
            if (!insertion.trim()) return;

            const canUseBridge = Boolean(iframeRef.current?.contentWindow) && !isCodeView;
            if (canUseBridge) {
                postCommand(activeSnippet.kind === 'css' ? 'appendCss' : 'appendScript', {
                    cssText: activeSnippet.kind === 'css' ? insertion : undefined,
                    jsText: activeSnippet.kind === 'js' ? insertion : undefined,
                    title: activeSnippet.title,
                });
            } else {
                const pageFile = files.find((f) => f.name === page);
                const html = pageFile?.content || '';
                let nextHtml = html || '<!doctype html><html><head></head><body></body></html>';
                const parser = new DOMParser();
                const doc = parser.parseFromString(nextHtml, 'text/html');

                if (activeSnippet.kind === 'css') {
                    const head = doc.head || doc.querySelector('head') || doc.documentElement;
                    let style = head.querySelector('style');
                    if (!style) {
                        style = doc.createElement('style');
                        head.appendChild(style);
                    }
                    const marker = `/* Snippet: ${activeSnippet.title} */`;
                    const existing = style.textContent || '';
                    if (!existing.includes(insertion)) {
                        style.textContent = [existing.trim(), marker, insertion].filter(Boolean).join('\n\n').trim() + '\n';
                    }
                } else {
                    const body = doc.body || doc.querySelector('body') || doc.documentElement;
                    const script = doc.createElement('script');
                    script.textContent = `\n// Snippet: ${activeSnippet.title}\n${insertion}\n`;
                    body.appendChild(script);
                }

                const doctypeMatch = nextHtml.match(/<!doctype[^>]*>/i)?.[0] || '<!doctype html>';
                nextHtml = `${doctypeMatch}\n${doc.documentElement.outerHTML}`;
                onFilesChange(setFileContent(files, page, nextHtml, 'html'));
            }

            setSnippetInsertStatus('inserted');
            if (snippetInsertTimerRef.current) window.clearTimeout(snippetInsertTimerRef.current);
            snippetInsertTimerRef.current = window.setTimeout(() => setSnippetInsertStatus('idle'), 1500);
        } catch {
            setSnippetInsertStatus('error');
            if (snippetInsertTimerRef.current) window.clearTimeout(snippetInsertTimerRef.current);
            snippetInsertTimerRef.current = window.setTimeout(() => setSnippetInsertStatus('idle'), 1500);
        }
    }, [activeSnippet, activeSnippetCode, buildSnippetClassBlock, currentPageName, editable, files, isCodeView, onFilesChange, postCommand]);

    const handleApplySnippetToSelection = useCallback(() => {
        if (!editable || !onFilesChange) return;
        if (!isDesignView) return;
        if (!selected?.id) return;
        if (!activeSnippet || activeSnippet.kind !== 'css') return;
        if (!snippetClassBlock?.css?.trim() || !snippetClassBlock.className) return;

        try {
            const canUseBridge = Boolean(iframeRef.current?.contentWindow);
            if (!canUseBridge) return;

            setUndoStack((prev) => [...prev, files.map((file) => ({ ...file }))]);
            setRedoStack([]);

            postCommand('appendCss', {
                cssText: snippetClassBlock.css,
                title: activeSnippet.title,
            });
            postCommand('applyClass', {
                id: selected.id,
                className: snippetClassBlock.className,
            });

            setSnippetInsertStatus('inserted');
            if (snippetInsertTimerRef.current) window.clearTimeout(snippetInsertTimerRef.current);
            snippetInsertTimerRef.current = window.setTimeout(() => setSnippetInsertStatus('idle'), 1500);
        } catch {
            setSnippetInsertStatus('error');
            if (snippetInsertTimerRef.current) window.clearTimeout(snippetInsertTimerRef.current);
            snippetInsertTimerRef.current = window.setTimeout(() => setSnippetInsertStatus('idle'), 1500);
        }
    }, [activeSnippet, editable, files, isDesignView, onFilesChange, postCommand, selected?.id, snippetClassBlock?.className, snippetClassBlock?.css]);

    usePreviewBridgeMessages({
        iframeRef,
        bridgeToken,
        activeTool,
        isDesignView,
        showLayers,
        pinnedSelectionToolsSet,
        isDraggingDesignPanel,
        selectedId,
        files,
        currentPageName,
        onFilesChange,
        onPreviewError,
        postCommand,
        computeDockedDesignPanelPos,
        designPanelRef,
        pendingSelectedElementScreenRectRef,
        lastSelectedElementScreenRectRef,
        lastIframeHtmlRef,
        setSelected,
        setOuterHtmlPayload,
        setIsOuterHtmlLoading,
        setIsDesignPanelDocked,
        setDesignPanelDefaultPos,
        setDesignPanelPos,
        setLayersTree,
        setFontsReport,
        setColorsReport,
    });

    const {
        applyAttr,
        applyOuterHtml,
        applyText,
        canRedo,
        canUndo,
        handleApplyBackground,
        handleApplyColorToSelection,
        handleApplyDetectedFontStyle,
        handleApplyThemePreset,
        handleApplyTypography,
        handleDelete,
        handleDisableImportedFont,
        handleDuplicate,
        handleHighlightColor,
        handleHighlightFontClass,
        handleInvertColorMode,
        handleRedo,
        handleRemoveBackground,
        handleRemoveColorClass,
        handleRemoveThemeColor,
        handleRemoveUnusedFonts,
        handleReplaceColorClass,
        handleReplaceColorClassWithTokens,
        handleReplaceThemeColor,
        handleReplaceThemeColorsBulk,
        handleSelectTextLayer,
        handleSetFontClassFamily,
        handleSetFontClassStyle,
        handleStandardizeColorsToTailwindPalette,
        handleUndo,
        handleUpdateGradientRecipe,
        requestOuterHtml,
    } = usePreviewEditActions({
        editable,
        files,
        onFilesChange,
        selectedId,
        currentPageName,
        currentPageHtml,
        undoStack,
        redoStack,
        iframeRef,
        postCommand,
        setUndoStack,
        setRedoStack,
        clearSelected: () => setSelected(null),
        setIsOuterHtmlLoading,
    });

    const [backgroundPresets, setBackgroundPresets] = useState<BackgroundPreset[]>(BACKGROUND_PRESETS);

    useEffect(() => {
        const cache = readBackgroundPresetsCache();
        if (cache?.items?.length) {
            setBackgroundPresets(cache.items);
        }

        const controller = new AbortController();
        // Merge built-in backgrounds with any user-published background components.
        fetch('/api/backgrounds', { cache: 'no-store', signal: controller.signal })
            .then((res) => (res.ok ? res.json() : null))
            .then((body: null | { items?: BackgroundPreset[] }) => {
                if (controller.signal.aborted) return;
                const items = Array.isArray(body?.items) ? body!.items! : null;
                if (!items || !items.length) return;
                setBackgroundPresets(items);
                writeBackgroundPresetsCache({ updatedAt: Date.now(), items });
            })
            .catch(() => {});
        return () => controller.abort();
    }, []);

    const activeBackground = useMemo(() => {
        return getActiveBackgroundFromHtml(currentPageHtml ?? '');
    }, [currentPageHtml]);

    const cleanedOuterHtml = useMemo(() => {
        if (!selected?.id) return '';
        if (!outerHtmlPayload || outerHtmlPayload.id !== selected.id) return '';
        return stripStudioAttributesFromFragment(outerHtmlPayload.html, PREVIEW_PIPELINE_CONFIG);
    }, [outerHtmlPayload, selected?.id]);

    const applyPromptEdit = useCallback((instruction: string) => {
        if (!selected?.id) return;
        if (!onSendPrompt) return;

        const cleanSnippet = cleanedOuterHtml.trim();
        if (!cleanSnippet) return;

        const trimmedInstruction = (instruction ?? '').trim();
        if (!trimmedInstruction) return;

        const snippetForPrompt = cleanSnippet.length > 6000 ? `${cleanSnippet.slice(0, 6000)}\n<!-- ...truncated... -->` : cleanSnippet;
        const selectedTag = (selected?.tagName || '').toLowerCase();
        const selectedClass = selected?.attrs?.class ? String(selected.attrs.class) : '';
        const prompt = [
            `Update ONLY the selected element in \`${currentPageName}\`. Do NOT change anything else on the page.`,
            ``,
            `Selected element: ${selectedTag || 'element'}${selectedClass ? ` (class="${selectedClass}")` : ''}`,
            `Important: Keep all other content EXACTLY the same.`,
            ``,
            `Current element HTML:`,
            '```html',
            snippetForPrompt,
            '```',
            ``,
            `Task: ${trimmedInstruction}`,
            ``,
            `Constraints:`,
            `- Modify only \`${currentPageName}\` (no new files)`,
            `- Only change this element (do not edit other sections, text, or components)`,
            `- Keep styles/JS working`,
            `- Prefer Tailwind utility classes for styling (especially colors)`,
            `- Avoid inline color styles and avoid hard-coded hex/rgb colors unless absolutely unavoidable`,
            `- Keep the rest of the page unchanged`,
        ].join('\n');

        onSendPrompt(prompt);
    }, [cleanedOuterHtml, currentPageName, onSendPrompt, selected?.attrs?.class, selected?.id, selected?.tagName]);

    const {
        handleCopyHtml,
        handleCopyToFigma,
        handleDownloadHtml,
        handleExportZip,
        handleImageFileChange,
        handlePickImage,
        uploadLibraryImageToSupabase,
    } = usePreviewExportFlow({
        editable,
        user,
        canAdminUploadImages,
        projectId,
        files,
        projectTitle,
        currentPageName,
        currentPageHtml: currentPageHtml ?? '',
        exporting,
        imageInputRef,
        iframeRef,
        copyTimerRef,
        figmaCopyTimerRef,
        onAuthClick,
        applyAttr,
        setExporting,
        setShowExportMenu,
        setUploadError,
        setIsUploadingImage,
        setCopyStatus,
        setFigmaCopyStatus,
    });

    const canDownloadZip = normalizedFiles.length > 1 || htmlPages.length > 1;

    const topButton =
        'px-2 py-[4px] rounded-full border border-border bg-muted text-muted-foreground ' +
        'hover:text-foreground hover:bg-background/60 micro active:scale-[0.98] ' +
        'text-xs font-semibold leading-none tracking-tight inline-flex items-center gap-1 whitespace-nowrap';

    const topRectButton =
        'px-2 py-[4px] rounded-lg border border-border bg-background text-foreground shadow-sm ' +
        'hover:bg-background micro active:scale-[0.98] ' +
        'text-xs font-semibold leading-none tracking-tight inline-flex items-center gap-1 whitespace-nowrap';

    const topIconButton =
        'px-2 py-[4px] rounded-full border border-border bg-muted text-muted-foreground ' +
        'hover:text-foreground hover:bg-background/60 micro active:scale-[0.98] ' +
        'text-xs font-semibold leading-none tracking-tight inline-flex items-center justify-center';

    const viewTabsWrap =
        'flex items-center gap-[1px] rounded-full border border-border bg-muted p-[2px] shadow-sm shrink-0';

    const viewTab =
        'px-2 py-[3px] rounded-full text-xs font-semibold leading-none tracking-tight micro whitespace-nowrap active:scale-[0.98] inline-flex items-center gap-1';

    const viewTabActive =
        'bg-background text-foreground shadow-sm';

    const viewTabInactive =
        'text-muted-foreground hover:text-foreground hover:bg-background/60';

    const viewIconTab =
        'px-2 py-[3px] rounded-full text-xs font-semibold leading-none tracking-tight micro active:scale-[0.98] inline-flex items-center justify-center';

    return ( 
        <div className="h-full flex flex-col bg-background border-l border-border"> 
            <div className="shrink-0 border-b border-border bg-background/90 relative z-30 px-3 py-2 space-y-2"> 
                <div className="flex items-center justify-between gap-2"> 
                    <div className="flex items-center gap-1.5 min-w-0 overflow-x-auto scrollbar-hide"> 
                        <button 
                            onClick={onToggleSidebar} 
                            className={topIconButton} 
                            title={isSidebarHidden ? 'Show sidebar' : 'Hide sidebar'} 
                        > 
                            {isSidebarHidden ? <Icons.PanelLeftOpen size={14} /> : <Icons.PanelLeftClose size={14} />} 
                        </button> 
 
                        <div className={viewTabsWrap}>
                            <button 
                                onClick={isPreviewView ? undefined : () => onViewModeChange('preview')} 
                                className={`${viewTab} ${isPreviewView ? viewTabActive : viewTabInactive}`}
                            > 
                                Preview
                            </button>
                            <button
                                onClick={isDesignView ? undefined : () => onViewModeChange('design')}
                                className={`${viewTab} ${isDesignView ? viewTabActive : viewTabInactive}`}
                            >
                                Design
                            </button>
                            <button
                                onClick={isCodeView ? undefined : () => onViewModeChange('code')}
                                className={`${viewTab} ${isCodeView ? viewTabActive : viewTabInactive}`}
                            >
                                Code 
                            </button> 
                        </div> 
  
                        <div className={viewTabsWrap}>
                            <button
                                onClick={() => {
                                    if (pinnedSelectionToolsSet.has('fonts')) {
                                        focusPinnedSelectionTool('fonts');
                                        return;
                                    }
                                    setActiveTool((prev) => (prev === 'fonts' ? null : 'fonts'));
                                }}
                                ref={fontsToolButtonRef}
                                className={`${viewTab} ${
                                    activeTool === 'fonts' || pinnedSelectionToolsSet.has('fonts')
                                        ? viewTabActive
                                        : viewTabInactive
                                }`}
                                title="Fonts"
                                data-selection-tool-trigger="true"
                            >
                                <Icons.Type size={12} className="shrink-0" />
                                <span>Fonts</span>
                            </button>
                            <button
                                onClick={() => {
                                    if (pinnedSelectionToolsSet.has('colors')) {
                                        focusPinnedSelectionTool('colors');
                                        return;
                                    }
                                    setActiveTool((prev) => (prev === 'colors' ? null : 'colors'));
                                }}
                                ref={colorsToolButtonRef}
                                className={`${viewTab} ${
                                    activeTool === 'colors' || pinnedSelectionToolsSet.has('colors')
                                        ? viewTabActive
                                        : viewTabInactive
                                }`}
                                title="Colors"
                                data-selection-tool-trigger="true"
                            >
                                <Icons.Paintbrush size={12} className="shrink-0" />
                                <span>Colors</span>
                            </button>
                            <button
                                onClick={() => {
                                    if (pinnedSelectionToolsSet.has('assets')) {
                                        focusPinnedSelectionTool('assets');
                                        return;
                                    }
                                    setActiveTool((prev) => (prev === 'assets' ? null : 'assets'));
                                }}
                                ref={assetsToolButtonRef}
                                className={`${viewTab} ${
                                    activeTool === 'assets' || pinnedSelectionToolsSet.has('assets')
                                        ? viewTabActive
                                        : viewTabInactive
                                }`}
                                title="Assets"
                                data-selection-tool-trigger="true"
                            >
                                <Icons.Image size={12} className="shrink-0" />
                                <span>Assets</span>
                            </button>
                        </div>

                        <div className={viewTabsWrap}>
                            <button
                                onClick={deviceViewport === 'desktop' ? undefined : () => setDeviceViewport('desktop')}
                                className={`${viewIconTab} ${deviceViewport === 'desktop' ? viewTabActive : viewTabInactive}`}
                                title="Desktop"
                                aria-label="Desktop"
                            >
                                <Icons.Monitor size={12} />
                            </button>
                            <button
                                onClick={deviceViewport === 'tablet' ? undefined : () => setDeviceViewport('tablet')}
                                className={`${viewIconTab} ${deviceViewport === 'tablet' ? viewTabActive : viewTabInactive}`}
                                title="Tablet"
                                aria-label="Tablet"
                            >
                                <Icons.Tablet size={12} />
                            </button>
                            <button
                                onClick={deviceViewport === 'mobile' ? undefined : () => setDeviceViewport('mobile')}
                                className={`${viewIconTab} ${deviceViewport === 'mobile' ? viewTabActive : viewTabInactive}`}
                                title="Mobile"
                                aria-label="Mobile"
                            >
                                <Icons.Smartphone size={12} />
                            </button>
                        </div>

                        <div className={viewTabsWrap} aria-label="Edit actions">
                            <button
                                onClick={() => {
                                    if (!onSaveChanges) return;
                                    void onSaveChanges();
                                }}
                                className={`${viewTab} gap-2 ${
                                    editable && isDirty && onSaveChanges && !isSavingChanges
                                        ? 'bg-primary text-primary-foreground shadow-sm'
                                        : 'text-muted-foreground opacity-60 pointer-events-none'
                                }`}
                                title={editable && isDirty && onSaveChanges ? 'Save changes' : 'No unsaved changes'}
                            >
                                {isSavingChanges ? <Icons.Loader2 size={14} className="animate-spin" /> : null}
                                Save
                            </button>

                            <button
                                onClick={handleUndo}
                                className={`${viewIconTab} ${canUndo ? viewTabActive : 'text-muted-foreground opacity-60 pointer-events-none'}`}
                                title={canUndo ? 'Undo' : 'Nothing to undo'}
                                aria-label="Undo"
                            >
                                <Icons.Undo size={14} />
                            </button>

                            <button
                                onClick={handleRedo}
                                className={`${viewIconTab} ${canRedo ? viewTabActive : 'text-muted-foreground opacity-60 pointer-events-none'}`}
                                title={canRedo ? 'Redo' : 'Nothing to redo'}
                                aria-label="Redo"
                            >
                                <Icons.Redo size={14} />
                            </button>

                            <button
                                onClick={() => {
                                    if (!onCancelChanges) return;
                                    onCancelChanges();
                                    setSelected(null);
                                    setUndoStack([]);
                                    setRedoStack([]);
                                }}
                                className={`${viewIconTab} ${
                                    editable && isDirty && onCancelChanges && !isSavingChanges
                                        ? viewTabActive
                                        : 'text-muted-foreground opacity-60 pointer-events-none'
                                }`}
                                title={editable && isDirty && onCancelChanges ? 'Discard changes' : 'No unsaved changes'}
                                aria-label="Discard changes"
                            >
                                <Icons.X size={14} />
                            </button>
                        </div>
 
                        {previewingVersion && ( 
                            <div className="ml-2 flex items-center gap-2 text-xs text-muted-foreground"> 
                                <span className="px-2 py-[4px] rounded-full border border-border bg-muted text-muted-foreground text-xs font-semibold leading-none tracking-tight micro whitespace-nowrap inline-flex items-center">
                                    Viewing v{previewingVersion.versionNumber} 
                                </span> 
                                <button onClick={onRestoreVersion} className={topButton} title="Restore this version"> 
                                    <Icons.Check size={14} /> 
                                    Restore
                                </button>
                                <button onClick={onBackToLatest} className={topButton} title="Back to latest">
                                    <Icons.ChevronRight size={14} />
                                    Latest
                                </button>
                            </div>
                        )}
                    </div>
 
                    <div className="flex items-center gap-1.5">
                        {isCodeView ? (
                            <button
                                type="button"
                                onClick={() => setShowSnippets(true)}
                                className={topIconButton}
                                title="Code snippets"
                            >
                                <Icons.FileCode size={14} />
                            </button>
                        ) : null}

                        <button onClick={onShareClick} className={topIconButton} title="Share">
                            <Icons.Share size={14} />
                        </button>

                        <div ref={exportMenuRef} className="relative">
                            <button
                                onClick={() => setShowExportMenu((prev) => !prev)}
                                className={`${topRectButton} ${exporting ? 'opacity-60 pointer-events-none' : ''}`}
                                title="Export"
                            >
                                {exporting ? <Icons.Loader2 size={14} className="animate-spin" /> : <Icons.Download size={14} />}
                                Export
                            </button>

                        {showExportMenu && ( 
                            <div className="absolute right-0 mt-2 w-56 rounded-2xl glass-strong glass-border glass-shadow overflow-hidden z-50"> 
                                <button 
                                    type="button" 
                                    onClick={() => { 
                                        setShowExportMenu(false); 
                                        handleDownloadHtml(); 
                                    }} 
                                    className="w-full px-4 py-3 text-left text-sm font-medium text-foreground hover:bg-muted micro flex items-center gap-2" 
                                > 
                                    <Icons.Download size={14} /> 
                                    Download HTML 
                                </button> 
                                <button 
                                    type="button" 
                                    onClick={() => { 
                                        setShowExportMenu(false); 
                                        handleCopyHtml(); 
                                    }} 
                                    className="w-full px-4 py-3 text-left text-sm font-medium text-foreground hover:bg-muted micro flex items-center gap-2" 
                                > 
                                    <Icons.Copy size={14} /> 
                                    {copyStatus === 'copied' ? 'Copied!' : copyStatus === 'error' ? 'Copy failed' : 'Copy HTML'} 
                                </button> 

                                {SHOW_FIGMA_EXPORT_UI ? (
                                    <button
                                        type="button"
                                        onClick={handleCopyToFigma}
                                        className="w-full px-4 py-3 text-left text-sm font-medium text-foreground hover:bg-muted micro flex items-center gap-2"
                                    >
                                        <Icons.Copy size={14} />
                                        {figmaCopyStatus === 'copied'
                                            ? 'Figma script copied'
                                            : figmaCopyStatus === 'error'
                                                ? 'Figma export failed'
                                                : 'Copy to Figma'}
                                    </button>
                                ) : null}
 
                                {canDownloadZip && ( 
                                    <button 
                                        type="button" 
                                        onClick={handleExportZip} 
                                        className="w-full px-4 py-3 text-left text-sm font-medium text-foreground hover:bg-muted micro flex items-center gap-2 border-t border-border" 
                                    > 
                                        <Icons.Folder size={14} /> 
                                        Download ZIP 
                                    </button> 
                                )} 
                            </div>
                        )}
                    </div>

                    {publishedSiteUrl ? (
                        <a
                            href={publishedSiteUrl}
                            target="_blank"
                            rel="noreferrer"
                            className={topIconButton}
                            title="View deployed site"
                        >
                            <Icons.ExternalLink size={14} />
                        </a>
                    ) : null}

                    {canPublish ? (
                        <button
                            onClick={onPublishClick}
                            className={topRectButton}
                            title={isPublic ? 'Manage publish' : 'Publish'}
                        >
                            <Icons.Globe size={14} />
                            {isPublic ? 'Published' : 'Publish'}
                        </button>
                    ) : null}

                    {!user ? (
                        <button onClick={onAuthClick} className={topIconButton} title="Sign in">
                            <Icons.User size={14} />
                        </button>
                    ) : (
                        <>
                        </>
                    )}
                </div>
            </div>
        </div>

            {pinnedSelectionTools.map((tool, index) => {
                const state = selectionToolPanelStateRef.current[tool];
                const pos = state.pos ?? state.defaultPos;
                const zIndex = 210 + index;
                const showResetPosition = Boolean(
                    state.defaultPos &&
                        state.pos &&
                        (Math.abs(state.pos.x - state.defaultPos.x) > 4 || Math.abs(state.pos.y - state.defaultPos.y) > 4)
                );

                return (
                    <div
                        key={`pinned-${tool}`}
                        ref={(el) => {
                            pinnedSelectionPanelRefs.current[tool] = el;
                        }}
                        className="fixed"
                        style={{
                            left: pos?.x ?? 0,
                            top: pos?.y ?? 0,
                            zIndex,
                        }}
                        onPointerDownCapture={() => focusPinnedSelectionTool(tool)}
                    >
                        <SelectionToolsModal
                            activeTool={tool}
                            isPinned
                            onTogglePinned={() => togglePinnedSelectionTool(tool)}
                            onClose={() => setPinnedSelectionTools((prev) => prev.filter((t) => t !== tool))}
                            fontsReport={fontsReport}
                            onRefreshFonts={refreshFontsReport}
                            onRemoveUnusedFonts={handleRemoveUnusedFonts}
                            onApplyTypography={handleApplyTypography}
                            onApplyDetectedFontStyle={handleApplyDetectedFontStyle}
                            onDisableImportedFont={handleDisableImportedFont}
                            onSetFontClassFamily={handleSetFontClassFamily}
                            onSetFontClassStyle={handleSetFontClassStyle}
                            onHighlightFontClass={handleHighlightFontClass}
                            colorsReport={colorsReport}
                            onRefreshColors={refreshColorsReport}
                            onApplyColorToSelection={(property, value) => handleApplyColorToSelection(property, value)}
                            onInvertColorMode={handleInvertColorMode}
                            onReplaceThemeColor={handleReplaceThemeColor}
                            onReplaceThemeColorsBulk={handleReplaceThemeColorsBulk}
                            onApplyThemePreset={handleApplyThemePreset}
                            onRemoveThemeColor={handleRemoveThemeColor}
                            onReplaceColorClass={handleReplaceColorClass}
                            onReplaceColorClassWithTokens={handleReplaceColorClassWithTokens}
                            onUpdateGradientRecipe={handleUpdateGradientRecipe}
                            onRemoveColorClass={handleRemoveColorClass}
                            onHighlightColor={handleHighlightColor}
                            onStandardizeColorsToTailwindPalette={handleStandardizeColorsToTailwindPalette}
                            selectionId={selected?.id}
                            backgroundPresets={backgroundPresets}
                            activeBackground={activeBackground}
                            onApplyBackground={handleApplyBackground}
                            onRemoveBackground={handleRemoveBackground}
                            pageHtml={currentPageHtml ?? ''}
                            canUploadBackgroundImage={Boolean(user) && canAdminUploadImages}
                            onUploadLibraryImage={uploadLibraryImageToSupabase}
                            onRequestSignIn={onAuthClick}
                            onDragStart={(event) => {
                                if (event.button !== 0) return;
                                const panel = pinnedSelectionPanelRefs.current[tool];
                                if (!panel) return;
                                const rect = panel.getBoundingClientRect();
                                const origin = state.pos ?? state.defaultPos ?? { x: rect.left, y: rect.top };
                                selectionDragRef.current = {
                                    tool,
                                    startX: event.clientX,
                                    startY: event.clientY,
                                    originX: origin.x,
                                    originY: origin.y,
                                    width: rect.width,
                                    height: rect.height,
                                    moved: false,
                                };
                                setIsDraggingSelectionPanel(true);
                            }}
                            showResetPosition={showResetPosition}
                            onResetPosition={() => {
                                if (!state.defaultPos) return;
                                state.docked = true;
                                state.pos = state.defaultPos;
                                forceSelectionToolsRerender((prev) => prev + 1);
                            }}
                            isDragging={isDraggingSelectionPanel}
                        />
                    </div>
                );
            })}

            {(isDesignView || isPreviewView || isCodeView) && activeTool && !pinnedSelectionToolsSet.has(activeTool) ? (
                <div
                    ref={selectionPanelRef}
                    className="fixed z-[260]"
                    style={{
                        left: (selectionPanelPos ?? selectionPanelDefaultPos)?.x ?? 0,
                        top: (selectionPanelPos ?? selectionPanelDefaultPos)?.y ?? 0,
                    }}
                >
                    <SelectionToolsModal
                        activeTool={activeTool}
                        isPinned={false}
                        onTogglePinned={() => togglePinnedSelectionTool(activeTool)}
                        onClose={() => setActiveTool(null)}
                        fontsReport={fontsReport}
                        onRefreshFonts={refreshFontsReport}
                        onRemoveUnusedFonts={handleRemoveUnusedFonts}
                        onApplyTypography={handleApplyTypography}
                        onApplyDetectedFontStyle={handleApplyDetectedFontStyle}
                        onDisableImportedFont={handleDisableImportedFont}
                        onSetFontClassFamily={handleSetFontClassFamily}
                        onSetFontClassStyle={handleSetFontClassStyle}
                        onHighlightFontClass={handleHighlightFontClass}
                        colorsReport={colorsReport}
                        onRefreshColors={refreshColorsReport}
                        onApplyColorToSelection={(property, value) => handleApplyColorToSelection(property, value)}
                        onInvertColorMode={handleInvertColorMode}
                        onReplaceThemeColor={handleReplaceThemeColor}
                        onReplaceThemeColorsBulk={handleReplaceThemeColorsBulk}
                        onApplyThemePreset={handleApplyThemePreset}
                        onRemoveThemeColor={handleRemoveThemeColor}
                        onReplaceColorClass={handleReplaceColorClass}
                        onReplaceColorClassWithTokens={handleReplaceColorClassWithTokens}
                        onUpdateGradientRecipe={handleUpdateGradientRecipe}
                        onRemoveColorClass={handleRemoveColorClass}
                        onHighlightColor={handleHighlightColor}
                        onStandardizeColorsToTailwindPalette={handleStandardizeColorsToTailwindPalette}
                        selectionId={selected?.id}
                        backgroundPresets={backgroundPresets}
                        activeBackground={activeBackground}
                        onApplyBackground={handleApplyBackground}
                        onRemoveBackground={handleRemoveBackground}
                        pageHtml={currentPageHtml ?? ''}
                        canUploadBackgroundImage={Boolean(user) && canAdminUploadImages}
                        onUploadLibraryImage={uploadLibraryImageToSupabase}
                        onRequestSignIn={onAuthClick}
                        onDragStart={(event) => {
                            if (event.button !== 0) return;
                            const panel = selectionPanelRef.current;
                            if (!panel) return;
                            const rect = panel.getBoundingClientRect();
                            const origin = selectionPanelPos ?? selectionPanelDefaultPos ?? { x: rect.left, y: rect.top };
                            selectionDragRef.current = {
                                tool: activeTool,
                                startX: event.clientX,
                                startY: event.clientY,
                                originX: origin.x,
                                originY: origin.y,
                                width: rect.width,
                                height: rect.height,
                                moved: false,
                            };
                            setIsDraggingSelectionPanel(true);
                        }}
                        showResetPosition={Boolean(
                            selectionPanelDefaultPos &&
                                selectionPanelPos &&
                                (Math.abs(selectionPanelPos.x - selectionPanelDefaultPos.x) > 4 ||
                                    Math.abs(selectionPanelPos.y - selectionPanelDefaultPos.y) > 4)
                        )}
                        onResetPosition={() => {
                            if (!activeTool) return;
                            if (!selectionPanelDefaultPos) return;
                            selectionToolPanelStateRef.current[activeTool].docked = true;
                            selectionToolPanelStateRef.current[activeTool].pos = selectionPanelDefaultPos;
                            setSelectionPanelPos(selectionPanelDefaultPos);
                        }}
                        isDragging={isDraggingSelectionPanel}
                    />
                </div>
            ) : null}

            {showSnippets && ( 
                <div className="fixed inset-0 z-[400]"> 
                    <button 
                        type="button" 
                        className="absolute inset-0 bg-black/40" 
                        onClick={() => setShowSnippets(false)} 
                        aria-label="Close snippets" 
                    /> 
                    <div className="absolute right-4 top-16 bottom-4 w-[900px] max-w-[calc(100vw-2rem)] rounded-3xl glass-strong glass-border glass-shadow overflow-hidden flex"> 
                        <div className="w-80 shrink-0 border-r border-border bg-card flex flex-col"> 
                            <div className="p-3 border-b border-border"> 
                                <div className="flex items-center justify-between gap-2"> 
                                    <div className="text-sm font-semibold text-foreground"> 
                                        Code Snippets 
                                    </div> 
                                    <button 
                                        type="button" 
                                        className="p-2 rounded-full text-muted-foreground micro hover:text-foreground hover:bg-muted" 
                                        onClick={() => setShowSnippets(false)} 
                                        title="Close" 
                                    > 
                                        <Icons.X size={14} /> 
                                    </button> 
                                </div> 
                                <div className="mt-2 relative"> 
                                    <Icons.Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /> 
                                    <input 
                                        value={snippetQuery} 
                                        onChange={(e) => setSnippetQuery(e.target.value)} 
                                        placeholder="Search snippets..." 
                                        className="w-full pl-9 pr-3 py-2 rounded-xl border border-border bg-background text-foreground text-sm placeholder:text-muted-foreground micro outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50" 
                                    /> 
                                </div> 
                            </div> 
 
                            <div className="flex-1 overflow-auto p-2 space-y-1"> 
                                {filteredSnippets.length === 0 ? ( 
                                    <div className="p-3 text-sm text-muted-foreground"> 
                                        No snippets found. 
                                    </div> 
                                ) : ( 
                                    filteredSnippets.map((snippet) => ( 
                                        <button
                                            key={snippet.id}
                                            type="button"
                                            onClick={() => setActiveSnippetId(snippet.id)} 
                                            className={`w-full text-left px-3 py-2 rounded-xl border transition-colors ${ 
                                                activeSnippet?.id === snippet.id 
                                                    ? 'border-primary bg-muted text-foreground' 
                                                    : 'border-transparent text-foreground hover:bg-muted' 
                                            }`} 
                                        > 
                                            <div className="text-xs font-semibold truncate">{snippet.title}</div> 
                                            <div className="mt-0.5 text-[11px] text-muted-foreground line-clamp-1"> 
                                                {snippet.description} 
                                            </div> 
                                            <div className="mt-1 flex items-center gap-1.5 flex-wrap"> 
                                                <span className="text-[10px] px-2 py-0.5 rounded-full border border-border bg-muted text-muted-foreground"> 
                                                    {snippet.kind.toUpperCase()} 
                                                </span> 
                                                {snippet.page ? ( 
                                                    <span className="text-[10px] px-2 py-0.5 rounded-full border border-border bg-muted text-muted-foreground truncate"> 
                                                        {snippet.page} 
                                                    </span> 
                                                ) : null} 
                                            </div> 
                                        </button> 
                                    )) 
                                )} 
                            </div> 
                        </div> 
 
                        <div className="flex-1 min-w-0 flex flex-col"> 
                            <div className="p-4 border-b border-border flex items-start justify-between gap-4"> 
                                <div className="min-w-0"> 
                                    <div className="text-sm font-semibold text-foreground truncate"> 
                                        {activeSnippet?.title || 'Snippet'} 
                                    </div> 
                                    <div className="mt-1 text-xs text-muted-foreground"> 
                                        {activeSnippet?.description || 'Select a snippet to view its code.'} 
                                    </div> 
                                </div> 
                                <div className="flex items-center gap-2 shrink-0"> 
                                    <button
                                        type="button"
                                        onClick={handleApplySnippetToSelection}
                                        className={`${topButton} ${canApplySnippetToSelection ? '' : 'opacity-40 pointer-events-none'}`}
                                        title={canApplySnippetToSelection ? `Apply to selected element (.${snippetClassBlock?.className})` : 'Select an element in Design mode to apply'}
                                    >
                                        <Icons.Sparkles size={16} />
                                        Apply
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleInsertSnippet}
                                        className={`${topButton} ${canInsertSnippet ? '' : 'opacity-40 pointer-events-none'}`}
                                        title={canInsertSnippet ? 'Insert into current page CSS/JS' : 'Insert is available in Design mode'}
                                    >
                                        <Icons.Plus size={16} />
                                        {snippetInsertStatus === 'inserted' ? 'Inserted!' : snippetInsertStatus === 'error' ? 'Insert failed' : 'Insert'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleCopySnippetAsClass}
                                        className={`${topButton} ${canCopySnippetAsClass ? '' : 'opacity-40 pointer-events-none'}`}
                                        title={canCopySnippetAsClass ? `Copy as .${snippetClassBlock?.className}` : 'Not available for this snippet'}
                                    >
                                        <Icons.Copy size={16} />
                                        {snippetClassCopyStatus === 'copied' ? 'Copied!' : snippetClassCopyStatus === 'error' ? 'Copy failed' : 'Copy as class'}
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleCopySnippet}
                                        className={`${topButton} ${activeSnippetCode?.trim() ? '' : 'opacity-40 pointer-events-none'}`}
                                    >
                                        <Icons.Copy size={16} />
                                        {snippetCopyStatus === 'copied' ? 'Copied!' : snippetCopyStatus === 'error' ? 'Copy failed' : 'Copy'}
                                    </button>
                                </div>
                            </div>

                            <div className="flex-1 min-h-0 bg-[#0c1216]"> 
                                <CodeEditor 
                                    value={activeSnippetCode || ''} 
                                    onChange={activeSnippet?.id ? (next) => { 
                                        setSnippetDrafts((prev) => ({ ...prev, [activeSnippet.id]: next })); 
                                    } : undefined} 
                                    language={activeSnippet?.kind === 'css'
                                        ? 'css'
                                        : activeSnippet?.kind === 'js'
                                            ? 'javascript'
                                            : activeSnippet?.kind === 'html'
                                                ? 'html'
                                                : 'text'}
                                    readOnly={!activeSnippet?.id}
                                />
                            </div>
                        </div>
                    </div>
                </div>
            )}

            <div className="flex-1 min-h-0 flex">
                {isCodeView ? (
                        <div
                            ref={codeSplitRef}
                            className={`flex-1 min-h-0 ${isCodeSplitHorizontal ? 'flex' : 'flex flex-col'}`}
                        >
                            <div className="min-w-0 min-h-0 bg-[#0c1216] flex flex-col flex-1"> 
                                <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-4"> 
                                    <div className="flex items-center gap-3 min-w-0"> 
                                        {htmlPages.length > 1 ? ( 
                                            <DropdownSelect
                                                value={currentPageName}
                                                label={currentPageName}
                                                onChange={(next) => {
                                                    lastIframeHtmlRef.current = '';
                                                    setActivePageName(next);
                                                    setActiveFileName(next);
                                                    setSelected(null);
                                                    setUndoStack([]);
                                                    setRedoStack([]);
                                                    setUploadError(null);
                                                }}
                                                options={htmlPages.map((name) => ({ value: name, label: name }))}
                                                triggerClassName="h-9 px-3 font-mono text-xs bg-black/20 border-white/10 text-white/80 hover:bg-black/30 shadow-none"
                                                contentClassName="min-w-56"
                                            />
                                        ) : ( 
                                            <div className="text-xs font-mono text-white/60 truncate"> 
                                                {currentPageName} 
                                            </div> 
                                        )} 
                                        <div className="text-[10px] text-white/40 truncate"> 
                                            Click in the preview to locate code 
                                        </div> 
                                    </div> 
                                    {isCodeView ? ( 
                                        <button 
                                            onClick={() => setShowSnippets(true)} 
                                            className="p-[7px] rounded-full border border-white/10 bg-black/20 text-white/80 hover:bg-black/30 micro active:scale-[0.98] inline-flex items-center justify-center" 
                                            title="Code snippets" 
                                        > 
                                            <Icons.FileCode size={16} /> 
                                        </button> 
                                    ) : null} 
                                </div> 

                                <div className="flex-1 min-h-0">
                                    <CodeEditor
                                        value={codeDraft}
                                        onChange={handleCodeDraftChange}
                                        language={editorLanguageForFileName(activeFileName || currentPageName)}
                                        readOnly={!editable}
                                        highlightLine={codeHighlightLine}
                                        scrollToLine={codeScrollTarget?.line || 0}
                                    />
                                </div>
                            </div>

                            {isCodeSplitHorizontal ? ( 
                                <div 
                                    ref={codeDividerRef} 
                                    role="separator" 
                                    aria-orientation="vertical" 
                                    onPointerDown={handleStartResizeCodeSplit} 
                                    className="group relative z-20 w-1.5 cursor-col-resize touch-none select-none overflow-visible" 
                                    title="Drag to resize" 
                                > 
                                    <div
                                        className={`pointer-events-none absolute inset-y-0 left-1/2 w-px -translate-x-1/2 rounded-full bg-white/18 ${
                                            isResizingCodeSplit ? 'bg-white/32' : 'group-hover:bg-white/26'
                                        }`}
                                    />
                                    <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 flex items-center justify-center"> 
                                        <div 
                                            className={`relative z-10 h-12 w-4.5 rounded-xl border border-white/22 bg-white/8 flex items-center justify-center text-white/65 micro ${
                                                isResizingCodeSplit
                                                    ? 'border-white/30 bg-white/12 text-white/80'
                                                    : 'group-hover:border-white/26 group-hover:bg-white/10 group-hover:text-white/74'
                                            }`} 
                                        > 
                                            <Icons.MoreVertical size={14} /> 
                                        </div> 
                                    </div> 
                                </div> 
                            ) : null} 
 
                            <div 
                                ref={codePreviewPaneRef} 
                                className={`${isCodeSplitHorizontal ? 'shrink-0' : 'border-t border-white/10'} bg-[#0c1216] flex flex-col min-w-0`} 
                                style={isCodeSplitHorizontal ? { width: codePreviewWidth } : { height: 520 }} 
                            > 
                                <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-3"> 
                                    <div className="flex items-center gap-3 min-w-0"> 
                                        <div className="text-xs font-mono text-white/60">Preview</div> 
                                        <div ref={zoomMenuRef} className="relative flex items-center gap-2"> 
                                            <button 
                                                type="button" 
                                                onClick={() => setShowZoomMenu((prev) => !prev)} 
                                                className={`${topButton} pr-2`} 
                                                title="Zoom" 
                                            > 
                                                <span className="tabular-nums">{Math.round(clampPreviewZoom(previewZoom) * 100)}%</span> 
                                                <Icons.ChevronDown size={14} className="text-muted-foreground" /> 
                                            </button> 
 
                                            {viewportLabel ? ( 
                                                <div className="text-[10px] text-white/50 tabular-nums"> 
                                                    {viewportLabel} 
                                                </div> 
                                            ) : null} 
 
                                            {showZoomMenu && ( 
                                                <div className="absolute left-0 mt-2 w-44 rounded-2xl glass-strong glass-border glass-shadow overflow-hidden z-50"> 
                                                    {PREVIEW_ZOOM_OPTIONS.map((value) => { 
                                                        const isActive = clampPreviewZoom(previewZoom) === value; 
                                                        return ( 
                                                            <button 
                                                                key={value} 
                                                                type="button" 
                                                                onClick={() => { 
                                                                    setPreviewZoom(value); 
                                                                    setShowZoomMenu(false); 
                                                                }} 
                                                                className={`w-full px-4 py-3 text-left text-sm font-medium hover:bg-muted micro flex items-center justify-between ${ 
                                                                    isActive ? 'text-primary' : 'text-foreground' 
                                                                }`} 
                                                            > 
                                                                <span className="tabular-nums">{Math.round(value * 100)}%</span> 
                                                                {isActive ? <Icons.Check size={14} /> : <span />} 
                                                            </button> 
                                                        ); 
                                                    })} 
                                                </div> 
                                            )} 
                                        </div> 
                                    </div> 
 
                                    <div className="text-[10px] text-white/50"> 
                                        Select an element to jump 
                                    </div> 
                                </div> 
 
                                <div ref={setCodePreviewViewportEl} className="flex-1 min-h-0 bg-[#0c1216] overflow-hidden"> 
                                    <div style={pageTransitionWrapperStyle}>
                                        <iframe 
                                            key={iframeKey}
                                            ref={iframeRef} 
                                            srcDoc={srcDoc} 
                                            onLoad={handleIframeLoad}
                                            sandbox="allow-scripts allow-forms allow-modals" 
                                            style={previewZoomStyle}
                                            className={`border-none bg-white ${isResizingCodeSplit ? 'pointer-events-none' : ''}`}
                                            title="Preview"
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                ) : (
                    <>
                        <div ref={handlePreviewContainerRef} className="flex-1 min-w-0 bg-white relative overflow-hidden">
                            {isDesignView ? ( 
                                <> 
                                    <div className="absolute left-4 top-4 z-20"> 
                                        <button 
                                            type="button" 
                                            onClick={() => { 
                                                setShowLayers((prev) => !prev); 
                                                setLayersTree(null); 
                                            }} 
                                            className="px-4 py-2 rounded-full glass-strong glass-border glass-shadow text-foreground text-sm font-medium micro flex items-center gap-2 hover:bg-muted" 
                                            title="Layers" 
                                        > 
                                            <Icons.Layout size={16} /> 
                                            Layers 
                                        </button> 
                                    </div> 

                                    {showLayers ? (
                                        <LayersPanel
                                            tree={layersTree}
                                            selectedId={selected?.id || ''}
                                            onSelect={(id) => postCommand('selectById', { id })}
                                            onClose={() => setShowLayers(false)}
                                        />
                                    ) : null}
                                </>
                            ) : null}
                            {deviceViewport === 'desktop' ? (
                                <div style={pageTransitionWrapperStyle} className="h-full w-full">
                                    <iframe
                                        key={iframeKey}
                                        ref={iframeRef}
                                        srcDoc={srcDoc}
                                        onLoad={handleIframeLoad}
                                        sandbox="allow-scripts allow-forms allow-modals"
                                        style={previewZoomStyle}
                                        className={`border-none ${isResizingCodeSplit ? 'pointer-events-none' : ''}`}
                                        title="Preview"
                                    />
                                </div>
                            ) : (
                                <div className="absolute inset-0 bg-background flex items-center justify-center">
                                    <div
                                        className="bg-card border border-border shadow-xl rounded-2xl overflow-hidden"
                                        style={{
                                            width: deviceDimensions.width,
                                            height: deviceDimensions.height,
                                            transform: `scale(${deviceScale})`,
                                            transformOrigin: 'center',
                                        }}
                                    >
                                        <div style={pageTransitionWrapperStyle} className="h-full w-full">
                                            <iframe
                                                key={iframeKey}
                                                ref={iframeRef}
                                                srcDoc={srcDoc}
                                                onLoad={handleIframeLoad}
                                                sandbox="allow-scripts allow-forms allow-modals"
                                                style={previewZoomStyle}
                                                className={`border-none ${isResizingCodeSplit ? 'pointer-events-none' : ''}`}
                                                title="Preview"
                                            />
                                        </div>
                                    </div>
                                </div>
                            )}
                            {isLoading && ( 
                                <div className="absolute inset-0 bg-black/40 flex items-center justify-center"> 
                                    <div className="flex items-center gap-3 px-4 py-2 rounded-full glass-strong glass-border glass-shadow text-foreground text-sm"> 
                                        <Icons.Loader2 size={18} className="animate-spin" /> 
                                        Generating... 
                                    </div> 
                                </div> 
                            )} 
                        </div>

                        {isDesignView && !activeTool && selected && (
                            <div
                                ref={designPanelRef}
                                className="fixed z-[120]"
                                style={{
                                    left: (designPanelPos ?? designPanelDefaultPos)?.x ?? 0,
                                    top: (designPanelPos ?? designPanelDefaultPos)?.y ?? 0,
                                }}
                            >
                                <DesignPanel
                                    selected={selected}
                                    editable={editable}
                                    canUploadImages={canUploadImages}
                                    isUploadingImage={isUploadingImage}
                                    uploadError={uploadError}
                                    user={user}
                                    projectId={projectId}
                                    currentPageName={currentPageName}
                                    htmlPages={htmlPages}
                                    projects={projects}
                                    currentFiles={files}
                                    onChangePage={setActivePageName}
                                    onClearSelection={() => setSelected(null)}
                                    onResetUndo={() => {
                                        setUndoStack([]);
                                        setRedoStack([]);
                                    }}
                                    onResetUploadError={() => setUploadError(null)}
                                    onResetLastIframeHtml={() => { lastIframeHtmlRef.current = ''; }}
                                    onUpdateSelectedText={(text) => setSelected((prev) => (prev ? { ...prev, text } : prev))}
                                    onUpdateSelectedAttr={(name, value) => setSelected((prev) => (prev ? { ...prev, attrs: { ...prev.attrs, [name]: value } } : prev))}
                                    onApplyText={applyText}
                                    onApplyAttr={applyAttr}
                                    onDuplicate={handleDuplicate}
                                    onDelete={handleDelete}
                                    onPickImage={handlePickImage}
                                    imageInputRef={imageInputRef}
                                    onImageFileChange={handleImageFileChange}
                                    onSelectTextLayer={handleSelectTextLayer}
                                    elementHtml={cleanedOuterHtml}
                                    isElementHtmlLoading={isOuterHtmlLoading}
                                    onRequestElementHtml={() => {
                                        if (selected?.id) requestOuterHtml(selected.id);
                                    }}
                                    onApplyElementHtml={applyOuterHtml}
                                    onApplyPrompt={applyPromptEdit}
                                    selectedModel={selectedModel}
                                    onSelectModel={onSelectModel}
                                    configuredProviders={configuredProviders}
                                    isFreePlan={isFreePlan}
                                    isLoading={isLoading}
                                    generationSteps={generationSteps}
                                    buildPlan={buildPlan}
                                    isDragging={isDraggingDesignPanel}
                                    onDragStart={(event) => {
                                        if (event.button !== 0) return;
                                        const panel = designPanelRef.current;
                                        if (!panel) return;
                                        const rect = panel.getBoundingClientRect();
                                        const origin = designPanelPos ?? designPanelDefaultPos ?? { x: rect.left, y: rect.top };
                                        designDragRef.current = {
                                            startX: event.clientX,
                                            startY: event.clientY,
                                            originX: origin.x,
                                            originY: origin.y,
                                            width: rect.width,
                                            height: rect.height,
                                            moved: false,
                                        };
                                        setIsDraggingDesignPanel(true);
                                    }}
                                    showResetPosition={Boolean(
                                        designPanelDefaultPos &&
                                        designPanelPos &&
                                        (Math.abs(designPanelPos.x - designPanelDefaultPos.x) > 4 ||
                                            Math.abs(designPanelPos.y - designPanelDefaultPos.y) > 4)
                                    )}
                                    onResetPosition={() => {
                                        if (designPanelDefaultPos) {
                                            setDesignPanelPos(designPanelDefaultPos);
                                            setIsDesignPanelDocked(true);
                                        }
                                    }}
                                />
                            </div>
                        )}
                    </>
                )}
            </div>
        </div>
    );
};
