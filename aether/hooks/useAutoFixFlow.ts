import { useCallback } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { MessageRole } from '../types';
import type { AIModel, File, GenerationStep, Message, Project } from '../types';
import { generateAppCodeStream } from '../services/gemini-proxy';
import { computeFilesSignature, mergeFiles } from '../lib/app-content-helpers';
import { getPreviewHtml, setFileContent } from '../lib/siteFiles';
import { sanitizePrompt } from '../lib/sanitize';

type UseAutoFixFlowArgs = {
  autoFixCount: number;
  isLoading: boolean;
  currentProjectId: string | null;
  currentProject: Project | undefined;
  selectedModel: AIModel;
  sessionTokenCountRef: MutableRefObject<number>;
  updateProject: (id: string, updates: Partial<Project>) => Promise<void>;
  setAutoFixCount: Dispatch<SetStateAction<number>>;
  setIsLoading: Dispatch<SetStateAction<boolean>>;
  setIsAutoFixing: Dispatch<SetStateAction<boolean>>;
  setGenerationSteps: Dispatch<SetStateAction<GenerationStep[]>>;
  setCurrentBuildPlan: Dispatch<SetStateAction<string>>;
  setCurrentBuildSummary: Dispatch<SetStateAction<string>>;
  setSavedFiles: Dispatch<SetStateAction<File[]>>;
  setSavedPreviewCode: Dispatch<SetStateAction<string>>;
  setSavedSignature: Dispatch<SetStateAction<string>>;
  setDraftFiles: Dispatch<SetStateAction<File[]>>;
  setDraftPreviewCode: Dispatch<SetStateAction<string>>;
  setDraftSignature: Dispatch<SetStateAction<string>>;
  setHistoryResetKey: Dispatch<SetStateAction<number>>;
};

export function useAutoFixFlow({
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
}: UseAutoFixFlowArgs) {
  const handleAutoFixError = useCallback(async (error: string) => {
    if (!currentProject || !currentProjectId) return;
    if (isLoading || autoFixCount >= 2) {
      console.warn('Auto-fix limit reached or already loading.');
      return;
    }

    setAutoFixCount((prev) => prev + 1);
    setIsLoading(true);
    setIsAutoFixing(true);
    setGenerationSteps([]);
    setCurrentBuildPlan('');
    setCurrentBuildSummary('');

    const generationStartTime = Date.now();

    const sysMsg: Message = {
      id: Date.now().toString(),
      role: MessageRole.SYSTEM,
      content: error,
      timestamp: Date.now(),
      isError: true,
    };

    const updatedMessages = [...currentProject.messages, sysMsg];
    await updateProject(currentProjectId, { messages: updatedMessages });

    try {
      const fixPrompt = `
        The project threw this runtime error: "${error}".

        This is a static site (HTML/CSS/JS). Identify which file(s) caused it and return the corrected content for ONLY the file(s) that need changes.
        Always keep \`index.html\` valid and deployable.

        Styling constraints:
        - Tailwind CDN stays enabled in \`index.html\` (https://cdn.tailwindcss.com).
        - Prefer Tailwind utility classes for styling, especially colors.
        - Avoid inline color styles and avoid hard-coded hex/rgb colors unless absolutely unavoidable.
       `;

      const fixValidation = sanitizePrompt(fixPrompt);
      if (!fixValidation.isValid) {
        throw new Error(fixValidation.error || 'Invalid prompt.');
      }

      const generatedData = await generateAppCodeStream(
        fixValidation.sanitizedPrompt,
        currentProject.files,
        (steps) => setGenerationSteps(steps),
        undefined,
        selectedModel
      );

      const fixTokens = generatedData.tokenCount || 0;
      sessionTokenCountRef.current += fixTokens;
      const cumulativeTokens = sessionTokenCountRef.current;

      const mergedFiles = mergeFiles(currentProject.files, generatedData.files);
      const derivedPreviewCode = getPreviewHtml(
        mergedFiles,
        generatedData.previewCode || currentProject.previewCode
      );
      const ensuredFiles = (() => {
        const hasHtml = mergedFiles.some((file) => file.name.toLowerCase().endsWith('.html'));
        if (hasHtml) return mergedFiles;
        if (!derivedPreviewCode?.trim()) return mergedFiles;
        return setFileContent(mergedFiles, 'index.html', derivedPreviewCode, 'html');
      })();

      const thinkingTime = Math.round((Date.now() - generationStartTime) / 1000);

      const aiMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: MessageRole.ASSISTANT,
        content: "I've repaired the error by updating the affected component.",
        timestamp: Date.now(),
        actions: generatedData.files.map((file) => {
          const lineCount = (file.content.match(/\n/g) || []).length + 1;
          return { fileName: file.name, lineCount };
        }),
        tokenCount: cumulativeTokens,
        thinkingTime,
      };

      await updateProject(currentProjectId, {
        messages: [...updatedMessages, aiMsg],
        files: ensuredFiles,
        previewCode: derivedPreviewCode,
      });

      const ensuredSignature = computeFilesSignature(ensuredFiles);
      setSavedFiles(ensuredFiles);
      setSavedPreviewCode(derivedPreviewCode);
      setSavedSignature(ensuredSignature);
      setDraftFiles(ensuredFiles);
      setDraftPreviewCode(derivedPreviewCode);
      setDraftSignature(ensuredSignature);
      setHistoryResetKey((prev) => prev + 1);
    } catch (failure: unknown) {
      console.error('Auto-fix failed:', failure);

      let errorMessage = 'I could not auto-fix the error due to a connection issue.';
      const errorLike = failure as { message?: string; status?: number };
      const loweredMessage = String(errorLike.message || '').toLowerCase();
      if (
        loweredMessage.includes('email_not_verified') ||
        loweredMessage.includes('verify your email to unlock free credits')
      ) {
        errorMessage = 'Auto-fix paused: verify your email to unlock free credits.';
      } else if (
        loweredMessage.includes('generation_quota_exceeded') ||
        loweredMessage.includes('monthly_limit_reached')
      ) {
        errorMessage = 'Auto-fix paused: plan generation limit reached.';
      } else if (errorLike.message?.includes('429') || errorLike.status === 429 || errorLike.message?.includes('quota')) {
        errorMessage = 'Auto-fix paused: API rate limit exceeded (429).';
      }

      const errorMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: MessageRole.ASSISTANT,
        content: errorMessage,
        timestamp: Date.now(),
        isError: true,
      };

      await updateProject(currentProjectId, {
        messages: [...updatedMessages, errorMsg],
      });
    } finally {
      setIsLoading(false);
      setIsAutoFixing(false);
    }
  }, [
    autoFixCount,
    currentProject,
    currentProjectId,
    isLoading,
    selectedModel,
    sessionTokenCountRef,
    setAutoFixCount,
    setCurrentBuildPlan,
    setCurrentBuildSummary,
    setDraftFiles,
    setDraftPreviewCode,
    setDraftSignature,
    setGenerationSteps,
    setHistoryResetKey,
    setIsAutoFixing,
    setIsLoading,
    setSavedFiles,
    setSavedPreviewCode,
    setSavedSignature,
    updateProject,
  ]);

  return { handleAutoFixError };
}
