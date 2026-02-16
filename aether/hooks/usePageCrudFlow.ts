import { useCallback, type Dispatch, type SetStateAction } from 'react';
import type { Project, File } from '../types';
import { MessageRole } from '../types';
import type { ProjectPage } from './useProjectPages';
import { buildNewPageHtml, isHtmlFileName, listHtmlPageFiles } from '../lib/app-content-helpers';
import { moveArrayItem } from '../lib/app-cms-helpers';
import { deleteProjectPageBySlug, fileNameToPageSlug, pageSlugToFileName } from '../lib/projectPagesSync';
import { removeFile, setFileContent } from '../lib/siteFiles';

type PendingPageGeneration = {
  fileName: string;
  pageSlug: string;
  pageTitle: string;
  createdAt: number;
};

type UsePageCrudFlowArgs = {
  currentProjectId: string | null;
  currentProject: Project | undefined;
  isPreviewingVersion: boolean;
  newPageName: string;
  editingPageName: string | null;
  pageRenameName: string;
  htmlPageFiles: string[];
  projectPageLimit: number;
  visibleFiles: File[];
  selectedPageName: string;
  persistProjectFiles: (nextFiles: File[]) => Promise<void>;
  refreshProjectPages: () => Promise<void>;
  updateProject: (id: string, updates: Partial<Project>) => Promise<void>;
  getPageBySlug: (slug: string) => ProjectPage | null;
  reorderPages: (orderedPageIds: string[]) => Promise<void>;
  setHeaderMenuError: (value: string | null) => void;
  setPendingPageGeneration: Dispatch<SetStateAction<PendingPageGeneration | null>>;
  setShowCreatePageInput: (value: boolean) => void;
  setEditingPageName: (value: string | null) => void;
  setNewPageName: (value: string) => void;
  setPageRenameName: (value: string) => void;
  setSelectedPageName: (value: string) => void;
  setIsReorderingPages: (value: boolean) => void;
};

export function usePageCrudFlow({
  currentProjectId,
  currentProject,
  isPreviewingVersion,
  newPageName,
  editingPageName,
  pageRenameName,
  htmlPageFiles,
  projectPageLimit,
  visibleFiles,
  selectedPageName,
  persistProjectFiles,
  refreshProjectPages,
  updateProject,
  getPageBySlug,
  reorderPages,
  setHeaderMenuError,
  setPendingPageGeneration,
  setShowCreatePageInput,
  setEditingPageName,
  setNewPageName,
  setPageRenameName,
  setSelectedPageName,
  setIsReorderingPages,
}: UsePageCrudFlowArgs) {
  const handleCreatePage = useCallback(async () => {
    if (!currentProjectId || !currentProject) return;
    if (isPreviewingVersion) {
      setHeaderMenuError('Return to latest version before editing pages.');
      return;
    }

    const trimmed = String(newPageName || '').trim();
    if (!trimmed) {
      setHeaderMenuError('Enter a page name.');
      return;
    }
    if (htmlPageFiles.length >= projectPageLimit) {
      setHeaderMenuError(`Page limit reached (${projectPageLimit}).`);
      return;
    }

    const existingSlugs = new Set(htmlPageFiles.map((name) => fileNameToPageSlug(name)));
    const initialSlug = fileNameToPageSlug(trimmed.endsWith('.html') ? trimmed : `${trimmed}.html`) || 'page';
    let uniqueSlug = initialSlug;
    let suffix = 2;
    while (existingSlugs.has(uniqueSlug)) {
      uniqueSlug = `${initialSlug}-${suffix}`;
      suffix += 1;
    }

    const fileName = pageSlugToFileName(uniqueSlug);
    const pageTitle = trimmed.replace(/\.(html|htm)$/i, '').trim() || uniqueSlug;
    const nextFiles = setFileContent(visibleFiles || [], fileName, buildNewPageHtml(pageTitle), 'html');

    try {
      await persistProjectFiles(nextFiles);
      await refreshProjectPages();
      await updateProject(currentProjectId, {
        messages: [
          ...(currentProject.messages || []),
          {
            id: `${Date.now()}-new-page`,
            role: MessageRole.ASSISTANT,
            content:
              `Page "${pageTitle}" is ready. What do you want to create on this page? ` +
              'Try: Features section, Products showcase, Pricing plans, About us, Contact + FAQ.',
            timestamp: Date.now(),
          },
        ],
      });
      setPendingPageGeneration({
        fileName,
        pageSlug: uniqueSlug,
        pageTitle,
        createdAt: Date.now(),
      });
      setShowCreatePageInput(false);
      setEditingPageName(null);
      setNewPageName('');
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to create page.';
      setHeaderMenuError(message);
    }
  }, [
    currentProject,
    currentProjectId,
    htmlPageFiles,
    isPreviewingVersion,
    newPageName,
    persistProjectFiles,
    projectPageLimit,
    refreshProjectPages,
    setEditingPageName,
    setHeaderMenuError,
    setNewPageName,
    setPendingPageGeneration,
    setShowCreatePageInput,
    updateProject,
    visibleFiles,
  ]);

  const handleStartRenamePage = useCallback((fileName: string) => {
    const normalized = String(fileName || '').trim();
    if (!normalized) return;
    setShowCreatePageInput(false);
    setEditingPageName(normalized);
    setPageRenameName(fileNameToPageSlug(normalized));
    setHeaderMenuError(null);
  }, [setEditingPageName, setHeaderMenuError, setPageRenameName, setShowCreatePageInput]);

  const handleConfirmRenamePage = useCallback(async () => {
    if (!currentProjectId || !currentProject) return;
    if (isPreviewingVersion) {
      setHeaderMenuError('Return to latest version before editing pages.');
      return;
    }
    const currentFileName = String(editingPageName || '').trim();
    if (!currentFileName) return;

    const currentSlug = fileNameToPageSlug(currentFileName);
    const pageMeta = getPageBySlug(currentSlug);
    if (pageMeta?.isDynamicPage) {
      setHeaderMenuError('Rename dynamic pages from CMS flow.');
      return;
    }

    const trimmed = String(pageRenameName || '').trim();
    if (!trimmed) {
      setHeaderMenuError('Enter a page name.');
      return;
    }

    const initialSlug = fileNameToPageSlug(trimmed.endsWith('.html') ? trimmed : `${trimmed}.html`);
    let uniqueSlug = initialSlug || 'page';
    const existingSlugs = new Set(
      htmlPageFiles
        .map((name) => fileNameToPageSlug(name))
        .filter((slug) => slug !== currentSlug)
    );
    let suffix = 2;
    while (existingSlugs.has(uniqueSlug)) {
      uniqueSlug = `${initialSlug}-${suffix}`;
      suffix += 1;
    }

    if (uniqueSlug === currentSlug) {
      setEditingPageName(null);
      setPageRenameName('');
      setHeaderMenuError(null);
      return;
    }

    const nextFileName = pageSlugToFileName(uniqueSlug);
    const existing = (visibleFiles || []).find((file) => file.name === currentFileName);
    if (!existing) {
      setHeaderMenuError('Page file not found.');
      return;
    }
    const withoutCurrent = removeFile(visibleFiles || [], currentFileName);
    const nextFiles = setFileContent(
      withoutCurrent,
      nextFileName,
      existing.content,
      existing.type || 'html'
    );

    try {
      await persistProjectFiles(nextFiles);
      await deleteProjectPageBySlug(currentProjectId, currentSlug);
      await refreshProjectPages();
      if (selectedPageName === currentFileName) setSelectedPageName(nextFileName);
      setPendingPageGeneration((prev) => {
        if (!prev || prev.fileName !== currentFileName) return prev;
        return {
          ...prev,
          fileName: nextFileName,
          pageSlug: uniqueSlug,
          pageTitle: nextFileName.replace(/\.(html|htm)$/i, ''),
        };
      });
      setEditingPageName(null);
      setPageRenameName('');
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to rename page.';
      setHeaderMenuError(message);
    }
  }, [
    currentProject,
    currentProjectId,
    editingPageName,
    getPageBySlug,
    htmlPageFiles,
    isPreviewingVersion,
    pageRenameName,
    persistProjectFiles,
    refreshProjectPages,
    selectedPageName,
    setEditingPageName,
    setHeaderMenuError,
    setPageRenameName,
    setPendingPageGeneration,
    setSelectedPageName,
    visibleFiles,
  ]);

  const handleDeletePage = useCallback(async (fileName: string) => {
    if (!currentProjectId || !currentProject) return;
    if (isPreviewingVersion) {
      setHeaderMenuError('Return to latest version before editing pages.');
      return;
    }
    if (htmlPageFiles.length <= 1) {
      setHeaderMenuError('At least one page is required.');
      return;
    }

    const normalized = String(fileName || '').trim();
    if (!normalized) return;
    if (!window.confirm(`Delete page "${normalized}"?`)) return;

    const nextFiles = removeFile(visibleFiles || [], normalized);
    const deletedSlug = fileNameToPageSlug(normalized);

    try {
      await persistProjectFiles(nextFiles);
      await deleteProjectPageBySlug(currentProjectId, deletedSlug);
      await refreshProjectPages();
      if (selectedPageName === normalized) {
        const remaining = listHtmlPageFiles(nextFiles);
        setSelectedPageName(remaining[0] || 'index.html');
      }
      setPendingPageGeneration((prev) => (prev?.fileName === normalized ? null : prev));
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to delete page.';
      setHeaderMenuError(message);
    }
  }, [
    currentProject,
    currentProjectId,
    htmlPageFiles.length,
    isPreviewingVersion,
    persistProjectFiles,
    refreshProjectPages,
    selectedPageName,
    setHeaderMenuError,
    setPendingPageGeneration,
    setSelectedPageName,
    visibleFiles,
  ]);

  const handleMovePage = useCallback(async (fileName: string, direction: -1 | 1) => {
    if (!currentProjectId || !currentProject) return;
    if (isPreviewingVersion) {
      setHeaderMenuError('Return to latest version before editing pages.');
      return;
    }

    const normalized = String(fileName || '').trim();
    if (!normalized) return;
    const fromIndex = htmlPageFiles.indexOf(normalized);
    if (fromIndex < 0) return;
    const toIndex = fromIndex + direction;
    if (toIndex < 0 || toIndex >= htmlPageFiles.length) return;

    const reorderedHtmlNames = moveArrayItem(htmlPageFiles, fromIndex, toIndex);
    const htmlFileMap = new Map(
      (visibleFiles || [])
        .filter((file) => isHtmlFileName(file.name))
        .map((file) => [file.name, file] as const)
    );
    const reorderedHtmlFiles: File[] = [];
    for (const name of reorderedHtmlNames) {
      const file = htmlFileMap.get(name);
      if (file) reorderedHtmlFiles.push(file);
    }
    const nonHtmlFiles = (visibleFiles || []).filter((file) => !isHtmlFileName(file.name));
    const nextFiles = [...reorderedHtmlFiles, ...nonHtmlFiles];

    setIsReorderingPages(true);
    try {
      await persistProjectFiles(nextFiles);
      const orderedPageIds = reorderedHtmlNames
        .map((name) => getPageBySlug(fileNameToPageSlug(name))?.id || null)
        .filter((id): id is string => Boolean(id));
      if (orderedPageIds.length === reorderedHtmlNames.length) {
        await reorderPages(orderedPageIds);
      }
      await refreshProjectPages();
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to reorder pages.';
      setHeaderMenuError(message);
    } finally {
      setIsReorderingPages(false);
    }
  }, [
    currentProject,
    currentProjectId,
    getPageBySlug,
    htmlPageFiles,
    isPreviewingVersion,
    persistProjectFiles,
    refreshProjectPages,
    reorderPages,
    setHeaderMenuError,
    setIsReorderingPages,
    visibleFiles,
  ]);

  return {
    handleCreatePage,
    handleDeletePage,
    handleMovePage,
    handleConfirmRenamePage,
    handleStartRenamePage,
  };
}
