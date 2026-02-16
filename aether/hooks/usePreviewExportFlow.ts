import { useCallback } from 'react';
import type { Dispatch, MutableRefObject, RefObject, SetStateAction } from 'react';
import type { User } from '@supabase/supabase-js';
import type { File } from '../types';
import { exportProjectAsZip } from '../lib/exportProject';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { saveAs } from 'file-saver';
import { buildFigmaImportScript, HOVER_ATTR, ID_ATTR, INJECT_ATTR, SELECTED_ATTR } from '../lib/preview-window-helpers';

type UsePreviewExportFlowArgs = {
  editable: boolean;
  user?: User | null;
  canAdminUploadImages: boolean;
  projectId?: string | null;
  files: File[];
  projectTitle: string;
  currentPageName: string;
  currentPageHtml: string;
  exporting: boolean;
  imageInputRef: RefObject<HTMLInputElement | null>;
  iframeRef: RefObject<HTMLIFrameElement | null>;
  copyTimerRef: MutableRefObject<number | null>;
  figmaCopyTimerRef: MutableRefObject<number | null>;
  onAuthClick?: () => void;
  applyAttr: (name: string, value: string) => void;
  setExporting: Dispatch<SetStateAction<boolean>>;
  setShowExportMenu: Dispatch<SetStateAction<boolean>>;
  setUploadError: Dispatch<SetStateAction<string | null>>;
  setIsUploadingImage: Dispatch<SetStateAction<boolean>>;
  setCopyStatus: Dispatch<SetStateAction<'idle' | 'copied' | 'error'>>;
  setFigmaCopyStatus: Dispatch<SetStateAction<'idle' | 'copied' | 'error'>>;
};

function getFileExtension(file: globalThis.File) {
  const index = file.name.lastIndexOf('.');
  if (index === -1) return '';
  return file.name.slice(index).toLowerCase();
}

async function uploadToAssetStorage(params: {
  file: globalThis.File;
  userId?: string;
  objectPath: string;
}) {
  const { file, objectPath } = params;
  const { error } = await supabase.storage
    .from('aether-assets')
    .upload(objectPath, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type || undefined,
    });
  if (error) throw error;

  const { data } = supabase.storage.from('aether-assets').getPublicUrl(objectPath);
  const publicUrl = data?.publicUrl ?? '';
  if (!publicUrl) {
    throw new Error('Unable to get public URL for uploaded image.');
  }
  return publicUrl;
}

async function copyHtmlToClipboard(html: string) {
  const payload = html ?? '';
  if (!payload.trim()) {
    throw new Error('No HTML available to copy.');
  }

  if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
    const htmlBlob = new Blob([payload], { type: 'text/html' });
    const textBlob = new Blob([payload], { type: 'text/plain' });
    await navigator.clipboard.write([new ClipboardItem({ 'text/html': htmlBlob, 'text/plain': textBlob })]);
    return;
  }

  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(payload);
    return;
  }

  throw new Error('Clipboard API is not available in this browser context.');
}

export function usePreviewExportFlow({
  editable,
  user,
  canAdminUploadImages,
  projectId,
  files,
  projectTitle,
  currentPageName,
  currentPageHtml,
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
}: UsePreviewExportFlowArgs) {
  const handlePickImage = useCallback(() => {
    setUploadError(null);
    if (!user) {
      onAuthClick?.();
      return;
    }
    if (!editable) return;
    imageInputRef.current?.click();
  }, [editable, imageInputRef, onAuthClick, setUploadError, user]);

  const uploadImageToSupabase = useCallback(async (file: globalThis.File) => {
    if (!user) {
      onAuthClick?.();
      throw new Error('Sign in to upload images.');
    }
    if (!canAdminUploadImages) {
      throw new Error('Only admin accounts can upload images right now.');
    }
    if (!editable) {
      throw new Error('Editing is disabled right now.');
    }
    if (!projectId) {
      throw new Error('Missing project id. Create/select a project first.');
    }
    if (!isSupabaseConfigured) {
      throw new Error('Supabase is not configured.');
    }

    const ext = getFileExtension(file);
    const objectId = typeof crypto?.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const objectPath = `projects/${projectId}/${objectId}${ext}`;
    return uploadToAssetStorage({ file, objectPath });
  }, [canAdminUploadImages, editable, onAuthClick, projectId, user]);

  const uploadLibraryImageToSupabase = useCallback(async (file: globalThis.File) => {
    if (!user) {
      onAuthClick?.();
      throw new Error('Sign in to upload images.');
    }
    if (!canAdminUploadImages) {
      throw new Error('Only admin accounts can upload images right now.');
    }
    if (!isSupabaseConfigured) {
      throw new Error('Supabase is not configured.');
    }

    const ext = getFileExtension(file);
    const objectId = typeof crypto?.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const objectPath = `library/users/${user.id}/${objectId}${ext}`;
    return uploadToAssetStorage({ file, userId: user.id, objectPath });
  }, [canAdminUploadImages, onAuthClick, user]);

  const handleImageFileChange = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = '';
    if (!file) return;

    setUploadError(null);
    try {
      setIsUploadingImage(true);
      const publicUrl = await uploadImageToSupabase(file);
      applyAttr('src', publicUrl);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Image upload failed.';
      setUploadError(message);
    } finally {
      setIsUploadingImage(false);
    }
  }, [applyAttr, setIsUploadingImage, setUploadError, uploadImageToSupabase]);

  const handleExport = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await exportProjectAsZip(projectTitle || 'aether-project', files);
    } finally {
      setExporting(false);
    }
  }, [exporting, files, projectTitle, setExporting]);

  const handleCopyHtml = useCallback(async () => {
    const html = currentPageHtml ?? '';
    if (!html.trim()) {
      setCopyStatus('error');
      return;
    }
    try {
      await copyHtmlToClipboard(html);
      setCopyStatus('copied');
      if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopyStatus('idle'), 1500);
    } catch {
      setCopyStatus('error');
    }
  }, [copyTimerRef, currentPageHtml, setCopyStatus]);

  const handleDownloadHtml = useCallback(() => {
    const html = currentPageHtml ?? '';
    if (!html.trim()) return;
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const fileName = currentPageName || 'index.html';
    saveAs(blob, fileName);
  }, [currentPageHtml, currentPageName]);

  const handleExportZip = useCallback(async () => {
    setShowExportMenu(false);
    await handleExport();
  }, [handleExport, setShowExportMenu]);

  const handleCopyToFigma = useCallback(async () => {
    const frame = iframeRef.current;
    const doc = frame?.contentDocument ?? frame?.contentWindow?.document ?? null;
    const root = doc?.body ?? null;

    if (!root) {
      setFigmaCopyStatus('error');
      if (figmaCopyTimerRef.current) window.clearTimeout(figmaCopyTimerRef.current);
      figmaCopyTimerRef.current = window.setTimeout(() => setFigmaCopyStatus('idle'), 1800);
      return;
    }
    const docForConversion = root.ownerDocument;
    const attrsToStrip = [ID_ATTR, SELECTED_ATTR, HOVER_ATTR];
    const removedAttributes: Array<{ element: Element; attr: string; value: string }> = [];
    const removedInjectedNodes: Array<{ node: Element; parent: Node; next: ChildNode | null }> = [];

    try {
      const injectedNodes = Array.from(docForConversion.querySelectorAll(`[${INJECT_ATTR}]`));
      const removableInjectedNodes = injectedNodes.filter((node) =>
        !injectedNodes.some((parent) => parent !== node && parent.contains(node))
      );
      for (const node of removableInjectedNodes) {
        const parent = node.parentNode;
        if (!parent) continue;
        removedInjectedNodes.push({ node, parent, next: node.nextSibling });
        parent.removeChild(node);
      }

      for (const attr of attrsToStrip) {
        docForConversion.querySelectorAll(`[${attr}]`).forEach((element) => {
          const value = element.getAttribute(attr);
          if (value == null) return;
          removedAttributes.push({ element, attr, value });
          element.removeAttribute(attr);
        });
      }

      const { htmlToFigma } = await import('@builder.io/html-to-figma/browser');
      const layers = htmlToFigma(root, true, false);
      const payload = {
        version: 1,
        source: 'aether-studio',
        pageName: currentPageName,
        projectTitle: projectTitle || currentPageName,
        layers,
      };
      const script = buildFigmaImportScript(payload);
      await navigator.clipboard.writeText(script);
      setFigmaCopyStatus('copied');
      setShowExportMenu(false);
      if (figmaCopyTimerRef.current) window.clearTimeout(figmaCopyTimerRef.current);
      figmaCopyTimerRef.current = window.setTimeout(() => setFigmaCopyStatus('idle'), 1800);
    } catch {
      setFigmaCopyStatus('error');
      if (figmaCopyTimerRef.current) window.clearTimeout(figmaCopyTimerRef.current);
      figmaCopyTimerRef.current = window.setTimeout(() => setFigmaCopyStatus('idle'), 1800);
    } finally {
      for (let index = removedInjectedNodes.length - 1; index >= 0; index -= 1) {
        const entry = removedInjectedNodes[index];
        if (entry.next && entry.next.parentNode === entry.parent) {
          entry.parent.insertBefore(entry.node, entry.next);
        } else {
          entry.parent.appendChild(entry.node);
        }
      }
      for (const entry of removedAttributes) {
        entry.element.setAttribute(entry.attr, entry.value);
      }
    }
  }, [
    currentPageName,
    figmaCopyTimerRef,
    iframeRef,
    projectTitle,
    setFigmaCopyStatus,
    setShowExportMenu,
  ]);

  return {
    handleCopyHtml,
    handleCopyToFigma,
    handleDownloadHtml,
    handleExport,
    handleExportZip,
    handleImageFileChange,
    handlePickImage,
    uploadLibraryImageToSupabase,
  };
}
