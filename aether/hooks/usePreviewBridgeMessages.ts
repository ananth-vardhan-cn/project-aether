import { useEffect } from 'react';
import type { Dispatch, MutableRefObject, RefObject, SetStateAction } from 'react';
import type { File } from '../types';
import type { TextLayer } from '../components/preview/DesignPanel';
import type { LayerNode } from '../components/preview/LayersPanel';
import type { ColorsReport, FontsReport } from '../components/SelectionToolsModal';
import { BRIDGE_SOURCE, PREVIEW_PIPELINE_CONFIG } from '../lib/preview-window-helpers';
import { setFileContent } from '../lib/siteFiles';
import { stripStudioArtifacts } from '../lib/previewPipeline';

type SelectionPayload = {
  id: string;
  tagName: string;
  text: string;
  hasChildElements: boolean;
  attrs: Record<string, string>;
  textLayers?: TextLayer[];
};

type ElementScreenRect = {
  left: number;
  top: number;
  width: number;
  height: number;
};

type UsePreviewBridgeMessagesArgs = {
  iframeRef: RefObject<HTMLIFrameElement | null>;
  bridgeToken: string;
  activeTool: 'fonts' | 'colors' | 'assets' | null;
  isDesignView: boolean;
  showLayers: boolean;
  pinnedSelectionToolsSet: Set<'fonts' | 'colors' | 'assets'>;
  isDraggingDesignPanel: boolean;
  selectedId: string | undefined;
  files: File[];
  currentPageName: string;
  onFilesChange?: (files: File[]) => void;
  onPreviewError?: (error: string) => void;
  postCommand: (command: string, payload?: Record<string, unknown>) => void;
  computeDockedDesignPanelPos: (
    elementRect: ElementScreenRect,
    panelWidth: number,
    panelHeight: number
  ) => { x: number; y: number };
  designPanelRef: RefObject<HTMLDivElement | null>;
  pendingSelectedElementScreenRectRef: MutableRefObject<ElementScreenRect | null>;
  lastSelectedElementScreenRectRef: MutableRefObject<ElementScreenRect | null>;
  lastIframeHtmlRef: MutableRefObject<string>;
  setSelected: Dispatch<SetStateAction<SelectionPayload | null>>;
  setOuterHtmlPayload: Dispatch<SetStateAction<{ id: string; html: string } | null>>;
  setIsOuterHtmlLoading: Dispatch<SetStateAction<boolean>>;
  setIsDesignPanelDocked: Dispatch<SetStateAction<boolean>>;
  setDesignPanelDefaultPos: Dispatch<SetStateAction<{ x: number; y: number } | null>>;
  setDesignPanelPos: Dispatch<SetStateAction<{ x: number; y: number } | null>>;
  setLayersTree: Dispatch<SetStateAction<LayerNode | null>>;
  setFontsReport: Dispatch<SetStateAction<FontsReport | null>>;
  setColorsReport: Dispatch<SetStateAction<ColorsReport | null>>;
};

export function usePreviewBridgeMessages({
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
}: UsePreviewBridgeMessagesArgs) {
  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;

    const handleMessage = (event: MessageEvent) => {
      if (!iframeRef.current?.contentWindow || event.source !== iframeRef.current.contentWindow) return;
      const data = event.data;
      if (!data || data.source !== BRIDGE_SOURCE) return;
      if (data.token !== bridgeToken) return;

      if (data.type === 'selection') {
        const nextSelection = data.payload || null;
        setSelected(nextSelection);
        setOuterHtmlPayload(null);
        setIsOuterHtmlLoading(false);
        setIsDesignPanelDocked(true);
        if (isDesignView && !activeTool && nextSelection?.id) {
          postCommand('getElementRect', { id: nextSelection.id });
        }
        return;
      }

      if (data.type === 'elementRect') {
        if (isDraggingDesignPanel) return;
        const id = data.payload?.id ? String(data.payload.id) : '';
        const rect = data.payload?.rect;
        const viewport = data.payload?.viewport;
        if (!id || !rect || !viewport) return;
        if (!selectedId || selectedId !== id) return;

        const frame = iframeRef.current;
        if (!frame) return;
        const iframeRect = frame.getBoundingClientRect();

        const viewportWidth = Number(viewport.width) || 0;
        const viewportHeight = Number(viewport.height) || 0;
        if (viewportWidth <= 0 || viewportHeight <= 0) return;

        const scaleX = iframeRect.width / viewportWidth;
        const scaleY = iframeRect.height / viewportHeight;

        const elementRect = {
          left: iframeRect.left + Number(rect.left || 0) * scaleX,
          top: iframeRect.top + Number(rect.top || 0) * scaleY,
          width: Number(rect.width || 0) * scaleX,
          height: Number(rect.height || 0) * scaleY,
        };

        const panel = designPanelRef.current;
        if (!panel) {
          pendingSelectedElementScreenRectRef.current = elementRect;
          return;
        }
        const panelRect = panel.getBoundingClientRect();
        const next = computeDockedDesignPanelPos(elementRect, panelRect.width, panelRect.height);
        lastSelectedElementScreenRectRef.current = elementRect;
        pendingSelectedElementScreenRectRef.current = null;
        setDesignPanelDefaultPos(next);
        setDesignPanelPos(next);
        return;
      }

      if (data.type === 'ready') {
        if (isDesignView && showLayers) {
          postCommand('getLayers', {});
        }
        if (activeTool === 'fonts' || pinnedSelectionToolsSet.has('fonts')) {
          postCommand('getFontsReport', {});
        }
        if (activeTool === 'colors' || pinnedSelectionToolsSet.has('colors')) {
          postCommand('getColorsReport', {});
        }
        return;
      }

      if (data.type === 'layers') {
        const nextTree = data.payload?.tree ?? null;
        setLayersTree(nextTree as LayerNode | null);
        return;
      }

      if (data.type === 'outerHtml') {
        const id = data.payload?.id ? String(data.payload.id) : '';
        const html = data.payload?.html ? String(data.payload.html) : '';
        if (!id || !html) {
          setIsOuterHtmlLoading(false);
          return;
        }
        setOuterHtmlPayload({ id, html });
        setIsOuterHtmlLoading(false);
        return;
      }

      if (data.type === 'error') {
        const message = data.payload?.message ? String(data.payload.message) : 'Unknown runtime error';
        onPreviewError?.(message);
        return;
      }

      if (data.type === 'fontsReport') {
        setFontsReport((data.payload ?? null) as FontsReport | null);
        return;
      }

      if (data.type === 'colorsReport') {
        setColorsReport((data.payload ?? null) as ColorsReport | null);
        return;
      }

      if (data.type === 'html') {
        const nextHtml = data.payload?.html ? String(data.payload.html) : '';
        if (!nextHtml || !onFilesChange) return;
        const cleaned = stripStudioArtifacts(nextHtml, PREVIEW_PIPELINE_CONFIG);
        lastIframeHtmlRef.current = cleaned;
        onFilesChange(setFileContent(files, currentPageName, cleaned, 'html'));
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [
    activeTool,
    bridgeToken,
    computeDockedDesignPanelPos,
    currentPageName,
    designPanelRef,
    files,
    iframeRef,
    isDesignView,
    isDraggingDesignPanel,
    lastIframeHtmlRef,
    lastSelectedElementScreenRectRef,
    onFilesChange,
    onPreviewError,
    pendingSelectedElementScreenRectRef,
    pinnedSelectionToolsSet,
    postCommand,
    selectedId,
    setColorsReport,
    setDesignPanelDefaultPos,
    setDesignPanelPos,
    setFontsReport,
    setIsDesignPanelDocked,
    setIsOuterHtmlLoading,
    setLayersTree,
    setOuterHtmlPayload,
    setSelected,
    showLayers,
  ]);
}
