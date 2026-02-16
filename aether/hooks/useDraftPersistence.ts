import { useCallback } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import type { File, Project } from '../types';
import { computeFilesSignature } from '../lib/app-content-helpers';
import { upsertProjectPagesFromFiles } from '../lib/projectPagesSync';
import { getPreviewHtml, removeFile } from '../lib/siteFiles';

type UseDraftPersistenceArgs = {
  currentProjectId: string | null;
  currentProject: Project | undefined;
  previewingVersion: boolean;
  savedPreviewCode: string;
  draftFiles: File[];
  savedFiles: File[];
  savedSignature: string;
  isSavingDraft: boolean;
  updateProject: (id: string, updates: Partial<Project>) => Promise<void>;
  setSavedFiles: Dispatch<SetStateAction<File[]>>;
  setSavedPreviewCode: Dispatch<SetStateAction<string>>;
  setSavedSignature: Dispatch<SetStateAction<string>>;
  setDraftFiles: Dispatch<SetStateAction<File[]>>;
  setDraftPreviewCode: Dispatch<SetStateAction<string>>;
  setDraftSignature: Dispatch<SetStateAction<string>>;
  setHistoryResetKey: Dispatch<SetStateAction<number>>;
  setIsSavingDraft: Dispatch<SetStateAction<boolean>>;
};

export function useDraftPersistence({
  currentProjectId,
  currentProject,
  previewingVersion,
  savedPreviewCode,
  draftFiles,
  savedFiles,
  savedSignature,
  isSavingDraft,
  updateProject,
  setSavedFiles,
  setSavedPreviewCode,
  setSavedSignature,
  setDraftFiles,
  setDraftPreviewCode,
  setDraftSignature,
  setHistoryResetKey,
  setIsSavingDraft,
}: UseDraftPersistenceArgs) {
  const persistProjectFiles = useCallback(async (nextFiles: File[]) => {
    if (!currentProjectId || !currentProject) return;

    const finalFiles = removeFile(nextFiles, 'snippets.json');
    const basePreview = savedPreviewCode || currentProject.previewCode || '';
    const nextPreview = getPreviewHtml(finalFiles, basePreview);

    await updateProject(currentProjectId, {
      files: finalFiles,
      previewCode: nextPreview,
    });
    await upsertProjectPagesFromFiles(currentProjectId, finalFiles);

    const nextSignature = computeFilesSignature(finalFiles);
    setSavedFiles(finalFiles);
    setSavedPreviewCode(nextPreview);
    setSavedSignature(nextSignature);
    setDraftFiles(finalFiles);
    setDraftPreviewCode(nextPreview);
    setDraftSignature(nextSignature);
    setHistoryResetKey((prev) => prev + 1);
  }, [
    currentProject,
    currentProjectId,
    savedPreviewCode,
    setDraftFiles,
    setDraftPreviewCode,
    setDraftSignature,
    setHistoryResetKey,
    setSavedFiles,
    setSavedPreviewCode,
    setSavedSignature,
    updateProject,
  ]);

  const handleFilesChange = useCallback((nextFiles: File[]) => {
    if (previewingVersion) return;
    const finalFiles = removeFile(nextFiles, 'snippets.json');
    const basePreview = savedPreviewCode || currentProject?.previewCode || '';
    const nextPreview = getPreviewHtml(finalFiles, basePreview);
    setDraftFiles(finalFiles);
    setDraftPreviewCode(nextPreview);
    setDraftSignature(computeFilesSignature(finalFiles));
  }, [
    currentProject?.previewCode,
    previewingVersion,
    savedPreviewCode,
    setDraftFiles,
    setDraftPreviewCode,
    setDraftSignature,
  ]);

  const handleSaveDraft = useCallback(async () => {
    if (previewingVersion) return;
    if (!currentProjectId || !currentProject) return;
    if (isSavingDraft) return;

    setIsSavingDraft(true);
    try {
      await persistProjectFiles(draftFiles);
    } finally {
      setIsSavingDraft(false);
    }
  }, [
    currentProject,
    currentProjectId,
    draftFiles,
    isSavingDraft,
    persistProjectFiles,
    previewingVersion,
    setIsSavingDraft,
  ]);

  const handleCancelDraft = useCallback(() => {
    if (previewingVersion) return;
    if (isSavingDraft) return;
    setDraftFiles(savedFiles);
    setDraftPreviewCode(savedPreviewCode);
    setDraftSignature(savedSignature);
    setHistoryResetKey((prev) => prev + 1);
  }, [
    isSavingDraft,
    previewingVersion,
    savedFiles,
    savedPreviewCode,
    savedSignature,
    setDraftFiles,
    setDraftPreviewCode,
    setDraftSignature,
    setHistoryResetKey,
  ]);

  return {
    handleCancelDraft,
    handleFilesChange,
    handleSaveDraft,
    persistProjectFiles,
  };
}
