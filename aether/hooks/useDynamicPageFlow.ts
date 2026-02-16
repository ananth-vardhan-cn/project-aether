import { useCallback } from 'react';
import type { File, Project } from '../types';
import { buildDynamicPageHtml } from '../lib/app-content-helpers';
import { fileNameToPageSlug, pageSlugToFileName, upsertDynamicProjectPage } from '../lib/projectPagesSync';

type CmsCollectionLite = {
  id: string;
  name: string;
  slug: string;
};

type UseDynamicPageFlowArgs = {
  currentProjectId: string | null;
  currentProject: Project | undefined;
  isPreviewingVersion: boolean;
  projectPageLimit: number;
  selectedDynamicCollectionId: string;
  cmsCollections: CmsCollectionLite[];
  htmlPageFiles: string[];
  visibleFiles: File[];
  ensureCmsEditorAccess: () => boolean;
  persistProjectFiles: (nextFiles: File[]) => Promise<void>;
  refreshProjectPages: () => Promise<void>;
  setHeaderMenuError: (value: string | null) => void;
  setSelectedPageName: (value: string) => void;
  setShowPagesMenu: (value: boolean) => void;
  setFileContent: (files: File[], fileName: string, content: string, type?: File['type']) => File[];
};

export function useDynamicPageFlow({
  currentProjectId,
  currentProject,
  isPreviewingVersion,
  projectPageLimit,
  selectedDynamicCollectionId,
  cmsCollections,
  htmlPageFiles,
  visibleFiles,
  ensureCmsEditorAccess,
  persistProjectFiles,
  refreshProjectPages,
  setHeaderMenuError,
  setSelectedPageName,
  setShowPagesMenu,
  setFileContent,
}: UseDynamicPageFlowArgs) {
  const handleCreateDynamicPage = useCallback(async (options?: { collectionId?: string; pageName?: string }) => {
    if (!ensureCmsEditorAccess()) return;
    if (!currentProjectId || !currentProject) return;
    if (isPreviewingVersion) {
      setHeaderMenuError('Return to latest version before editing pages.');
      return;
    }
    if (htmlPageFiles.length >= projectPageLimit) {
      setHeaderMenuError(`Page limit reached (${projectPageLimit}).`);
      return;
    }

    const targetCollectionId = String(options?.collectionId || selectedDynamicCollectionId || '').trim();
    const collection = cmsCollections.find((item) => item.id === targetCollectionId);
    if (!collection) {
      setHeaderMenuError('Choose a CMS collection first.');
      return;
    }

    const requestedName = String(options?.pageName || '').trim() || `${collection.name} Template`;
    const requestedSlug = fileNameToPageSlug(requestedName.endsWith('.html') ? requestedName : `${requestedName}.html`);
    const existingSlugs = new Set(htmlPageFiles.map((name) => fileNameToPageSlug(name)));
    const baseSlug = fileNameToPageSlug(collection.slug || requestedSlug || 'dynamic-page');
    let uniqueSlug = baseSlug;
    let suffix = 2;
    while (existingSlugs.has(uniqueSlug)) {
      uniqueSlug = `${baseSlug}-${suffix}`;
      suffix += 1;
    }

    const fileName = pageSlugToFileName(uniqueSlug);
    const generatedHtml = buildDynamicPageHtml(collection.name);
    const nextFiles = setFileContent(
      visibleFiles || [],
      fileName,
      generatedHtml,
      'html'
    );

    try {
      await persistProjectFiles(nextFiles);
      await upsertDynamicProjectPage(currentProjectId, {
        pageSlug: uniqueSlug,
        name: requestedName,
        code: generatedHtml,
        collectionId: collection.id,
        sortOrder: htmlPageFiles.length,
      });
      await refreshProjectPages();
      setSelectedPageName(fileName);
      setShowPagesMenu(false);
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to create dynamic page.';
      setHeaderMenuError(message);
    }
  }, [
    cmsCollections,
    currentProject,
    currentProjectId,
    ensureCmsEditorAccess,
    htmlPageFiles,
    isPreviewingVersion,
    persistProjectFiles,
    projectPageLimit,
    refreshProjectPages,
    selectedDynamicCollectionId,
    setFileContent,
    setHeaderMenuError,
    setSelectedPageName,
    setShowPagesMenu,
    visibleFiles,
  ]);

  return { handleCreateDynamicPage };
}
