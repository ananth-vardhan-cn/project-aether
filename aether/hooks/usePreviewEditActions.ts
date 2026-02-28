import { useCallback, useMemo } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { File } from '../types';
import type { BackgroundPreset } from '../lib/backgroundComponents';
import { applyBackgroundToHtml, removeBackgroundFromHtml, type BackgroundScope } from '../lib/backgroundComponents';
import { setFileContent } from '../lib/siteFiles';

type UsePreviewEditActionsArgs = {
  editable: boolean;
  files: File[];
  onFilesChange?: (files: File[]) => void;
  selectedId?: string;
  currentPageName: string;
  currentPageHtml: string;
  undoStack: File[][];
  redoStack: File[][];
  iframeRef: RefObject<HTMLIFrameElement | null>;
  postCommand: (command: string, payload?: Record<string, unknown>) => void;
  setUndoStack: Dispatch<SetStateAction<File[][]>>;
  setRedoStack: Dispatch<SetStateAction<File[][]>>;
  clearSelected: () => void;
  setIsOuterHtmlLoading: Dispatch<SetStateAction<boolean>>;
};

export function usePreviewEditActions({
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
  clearSelected,
  setIsOuterHtmlLoading,
}: UsePreviewEditActionsArgs) {
  const cloneFiles = useCallback((input: File[]) => input.map((file) => ({ ...file })), []);

  const pushUndo = useCallback(() => {
    if (!editable || !onFilesChange) return;
    setUndoStack((prev) => [...prev, cloneFiles(files)]);
    setRedoStack([]);
  }, [cloneFiles, editable, files, onFilesChange, setRedoStack, setUndoStack]);

  const handleUndo = useCallback(() => {
    if (!editable || !onFilesChange) return;
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.slice(0, -1);
      const snapshot = prev[prev.length - 1];
      setRedoStack((redoPrev) => [...redoPrev, cloneFiles(files)]);
      onFilesChange(cloneFiles(snapshot));
      clearSelected();
      return next;
    });
  }, [clearSelected, cloneFiles, editable, files, onFilesChange, setRedoStack, setUndoStack]);

  const handleRedo = useCallback(() => {
    if (!editable || !onFilesChange) return;
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev.slice(0, -1);
      const snapshot = prev[prev.length - 1];
      setUndoStack((undoPrev) => [...undoPrev, cloneFiles(files)]);
      onFilesChange(cloneFiles(snapshot));
      clearSelected();
      return next;
    });
  }, [clearSelected, cloneFiles, editable, files, onFilesChange, setRedoStack, setUndoStack]);

  const applyText = useCallback((text: string) => {
    if (!editable || !selectedId) return;
    pushUndo();
    postCommand('setText', { id: selectedId, text });
  }, [editable, postCommand, pushUndo, selectedId]);

  const applyAttr = useCallback((name: string, value: string) => {
    if (!editable || !selectedId) return;
    pushUndo();
    postCommand('setAttr', { id: selectedId, name, value });
  }, [editable, postCommand, pushUndo, selectedId]);

  const handleRemoveUnusedFonts = useCallback(() => {
    if (!editable) return;
    pushUndo();
    postCommand('removeUnusedFonts', {});
  }, [editable, postCommand, pushUndo]);

  const handleApplyTypography = useCallback((settings: unknown) => {
    if (!editable) return;
    pushUndo();
    postCommand('setTypography', settings as Record<string, unknown>);
  }, [editable, postCommand, pushUndo]);

  const handleApplyDetectedFontStyle = useCallback((styleKey: string, update: { weight?: number; tracking?: string; italic?: boolean }) => {
    if (!editable) return;
    if (!styleKey) return;
    pushUndo();
    postCommand('setDetectedFontStyle', { styleKey, ...update });
  }, [editable, postCommand, pushUndo]);

  const handleDisableImportedFont = useCallback((family: string) => {
    if (!editable) return;
    const name = String(family || '').trim();
    if (!name) return;
    pushUndo();
    postCommand('disableFont', { family: name });
  }, [editable, postCommand, pushUndo]);

  const handleSetFontClassFamily = useCallback((fromClass: string, toClass: string, customFamily?: string) => {
    if (!editable) return;
    const from = String(fromClass || '').trim();
    const to = String(toClass || '').trim();
    if (!from || !to) return;
    pushUndo();
    postCommand('setFontClassFamily', { fromClass: from, toClass: to, customFamily: customFamily || '' });
  }, [editable, postCommand, pushUndo]);

  const handleSetFontClassStyle = useCallback((className: string, update: { weight?: number; tracking?: string; italic?: boolean }) => {
    if (!editable) return;
    const classToken = String(className || '').trim();
    if (!classToken) return;
    pushUndo();
    postCommand('setFontClassStyle', { className: classToken, ...update });
  }, [editable, postCommand, pushUndo]);

  const handleHighlightFontClass = useCallback((className: string, enabled: boolean) => {
    const classToken = String(className || '').trim();
    if (!classToken) return;
    postCommand('setClassHighlight', { className: classToken, enabled: Boolean(enabled) });
  }, [postCommand]);

  const handleApplyColorToSelection = useCallback((property: string, value: string) => {
    if (!editable) return;
    if (!selectedId) return;
    pushUndo();
    postCommand('setStyleProperty', { id: selectedId, property, value });
  }, [editable, postCommand, pushUndo, selectedId]);

  const handleInvertColorMode = useCallback(() => {
    if (!editable) return;
    pushUndo();
    postCommand('invertColorMode', {});
  }, [editable, postCommand, pushUndo]);

  const handleReplaceThemeColor = useCallback((fromBase: string, toBase: string) => {
    if (!editable) return;
    const from = String(fromBase || '').trim();
    const to = String(toBase || '').trim();
    if (!from || !to || from === to) return;
    pushUndo();
    postCommand('replaceThemeColor', { fromBase: from, toBase: to });
  }, [editable, postCommand, pushUndo]);

  const handleReplaceThemeColorsBulk = useCallback((fromBases: string[], toBase: string) => {
    if (!editable) return;
    const to = String(toBase || '').trim();
    if (!to) return;
    const list = Array.isArray(fromBases) ? fromBases.map((item) => String(item || '').trim()).filter(Boolean) : [];
    if (list.length === 0) return;
    pushUndo();
    postCommand('replaceThemeColorsBulk', { fromBases: list, toBase: to });
  }, [editable, postCommand, pushUndo]);

  const handleApplyThemePreset = useCallback((toBase: string) => {
    if (!editable) return;
    const to = String(toBase || '').trim();
    if (!to) return;
    pushUndo();
    postCommand('applyThemePreset', { toBase: to });
  }, [editable, postCommand, pushUndo]);

  const handleRemoveThemeColor = useCallback((base: string) => {
    if (!editable) return;
    const value = String(base || '').trim();
    if (!value) return;
    pushUndo();
    postCommand('removeThemeColor', { base: value });
  }, [editable, postCommand, pushUndo]);

  const handleReplaceColorClass = useCallback((className: string, toValue: string) => {
    if (!editable) return;
    const classToken = String(className || '').trim();
    const value = String(toValue || '').trim();
    if (!classToken || !value) return;
    pushUndo();
    postCommand('replaceColorClass', { className: classToken, toValue: value });
  }, [editable, postCommand, pushUndo]);

  const handleReplaceColorClassWithTokens = useCallback((fromClass: string, toTokens: string) => {
    if (!editable) return;
    const from = String(fromClass || '').trim();
    const tokens = String(toTokens || '').trim();
    if (!from || !tokens) return;
    pushUndo();
    postCommand('replaceColorClassWithTokens', { fromClass: from, toTokens: tokens });
  }, [editable, postCommand, pushUndo]);

  const handleUpdateGradientRecipe = useCallback((fromRecipe: string, toRecipe: string) => {
    if (!editable) return;
    const from = String(fromRecipe || '').trim();
    const to = String(toRecipe || '').trim();
    if (!from || !to || from === to) return;
    pushUndo();
    postCommand('updateGradientRecipe', { fromRecipe: from, toRecipe: to });
  }, [editable, postCommand, pushUndo]);

  const handleRemoveColorClass = useCallback((className: string) => {
    if (!editable) return;
    const classToken = String(className || '').trim();
    if (!classToken) return;
    pushUndo();
    postCommand('removeColorClass', { className: classToken });
  }, [editable, postCommand, pushUndo]);

  const handleHighlightColor = useCallback((payload: { className?: string; themeBase?: string; enabled: boolean }) => {
    postCommand('setColorHighlight', payload as unknown as Record<string, unknown>);
  }, [postCommand]);

  const handleStandardizeColorsToTailwindPalette = useCallback(() => {
    if (!editable) return;
    const ok = window.confirm(
      'Standardize colors to Tailwind palette tokens?\n\nThis converts inline styles and custom Tailwind colors (e.g. bg-brand-*) into the closest Tailwind palette classes so theme/preset swaps affect more of the site. Closest-match conversion may slightly change exact colors.'
    );
    if (!ok) return;
    pushUndo();
    postCommand('standardizeColorsToTailwindPalette', {});
  }, [editable, postCommand, pushUndo]);

  const handleApplyBackground = useCallback((preset: BackgroundPreset, options?: { scope?: BackgroundScope }) => {
    if (!editable || !onFilesChange) return;
    pushUndo();
    const next = applyBackgroundToHtml(currentPageHtml ?? '', preset, options);
    onFilesChange(setFileContent(files, currentPageName, next, 'html'));
  }, [currentPageHtml, currentPageName, editable, files, onFilesChange, pushUndo]);

  const handleRemoveBackground = useCallback(() => {
    if (!editable || !onFilesChange) return;
    pushUndo();
    const next = removeBackgroundFromHtml(currentPageHtml ?? '');
    onFilesChange(setFileContent(files, currentPageName, next, 'html'));
  }, [currentPageHtml, currentPageName, editable, files, onFilesChange, pushUndo]);

  const handleSelectTextLayer = useCallback((id: string) => {
    if (!id) return;
    postCommand('selectById', { id });
  }, [postCommand]);

  const requestOuterHtml = useCallback((id: string) => {
    if (!id) return;
    if (!iframeRef.current?.contentWindow) return;
    setIsOuterHtmlLoading(true);
    postCommand('getOuterHtml', { id });
  }, [iframeRef, postCommand, setIsOuterHtmlLoading]);

  const applyOuterHtml = useCallback((html: string) => {
    if (!editable || !selectedId) return;
    const trimmed = (html ?? '').trim();
    if (!trimmed) return;
    pushUndo();
    postCommand('setOuterHtml', { id: selectedId, html: trimmed });
  }, [editable, postCommand, pushUndo, selectedId]);

  const handleDuplicate = useCallback(() => {
    if (!editable || !selectedId) return;
    pushUndo();
    postCommand('duplicate', { id: selectedId });
  }, [editable, postCommand, pushUndo, selectedId]);

  const handleDelete = useCallback(() => {
    if (!editable || !selectedId) return;
    pushUndo();
    postCommand('delete', { id: selectedId });
  }, [editable, postCommand, pushUndo, selectedId]);

  const canUndo = useMemo(() => editable && undoStack.length > 0, [editable, undoStack.length]);
  const canRedo = useMemo(() => editable && redoStack.length > 0, [editable, redoStack.length]);

  return {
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
    pushUndo,
    requestOuterHtml,
  };
}
