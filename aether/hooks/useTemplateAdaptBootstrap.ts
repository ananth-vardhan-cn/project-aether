import { useEffect, useRef } from 'react';
import type { MutableRefObject } from 'react';
import type { AIModel, ChatAttachment, Project } from '../types';
import type { TemplateManifest } from '@/lib/marketplace-types';
import { getPromptLimits } from '../lib/sanitize';
import { truncateReferenceText, utf8ByteLength } from '../lib/app-content-helpers';

type PendingTemplateAdapt = {
  projectId: string;
  slug: string;
  title: string;
  prompt: string;
  modelId: string;
};

type UseTemplateAdaptBootstrapArgs = {
  authLoading: boolean;
  isAuthenticated: boolean;
  currentProjectId: string | null;
  currentProject: Project | undefined;
  isLoading: boolean;
  pendingTemplateAdapt: PendingTemplateAdapt | null;
  selectedModel: AIModel;
  allModels: AIModel[];
  sessionAccessToken?: string;
  isMountedRef: MutableRefObject<boolean>;
  setSelectedModel: (model: AIModel) => void;
  setPendingTemplateAdapt: (value: PendingTemplateAdapt | null) => void;
  handleSendMessage: (content: string, attachments?: ChatAttachment[]) => Promise<void>;
};

export function useTemplateAdaptBootstrap({
  authLoading,
  isAuthenticated,
  currentProjectId,
  currentProject,
  isLoading,
  pendingTemplateAdapt,
  selectedModel,
  allModels,
  sessionAccessToken,
  isMountedRef,
  setSelectedModel,
  setPendingTemplateAdapt,
  handleSendMessage,
}: UseTemplateAdaptBootstrapArgs) {
  const templateAdaptBootstrapRef = useRef<string | null>(null);
  const normalizeModelId = (value: string) => {
    const normalized = String(value || '').trim();
    if (normalized === 'gemini-3-pro-preview') return 'gemini-3.1-pro-preview';
    return normalized;
  };

  useEffect(() => {
    if (!pendingTemplateAdapt) return;
    if (authLoading) return;
    if (!isAuthenticated) return;
    if (!currentProjectId || currentProjectId !== pendingTemplateAdapt.projectId) return;
    if (!currentProject) return;
    if (isLoading) return;

    const targetModelId = normalizeModelId(pendingTemplateAdapt.modelId || '');
    if (targetModelId) {
      const targetModel = allModels.find((model) => model.id === targetModelId);
      if (targetModel && targetModel.id !== selectedModel.id) {
        setSelectedModel(targetModel);
        return;
      }
    }

    const runKey = [
      pendingTemplateAdapt.projectId,
      pendingTemplateAdapt.slug,
      pendingTemplateAdapt.prompt,
      targetModelId || selectedModel.id,
    ].join('|');
    if (templateAdaptBootstrapRef.current === runKey) return;
    templateAdaptBootstrapRef.current = runKey;

    const run = async () => {
      const slug = String(pendingTemplateAdapt.slug || '').trim();
      const title = String(pendingTemplateAdapt.title || '').trim() || slug || 'Template';
      const normalizedPrompt = String(pendingTemplateAdapt.prompt || '').trim();
      const adaptMessage = `Adapt from "${title}" while respecting the original style system and structure.\n${normalizedPrompt}`;

      const clearUrlState = () => {
        const cleanedUrl = new URL(window.location.href);
        cleanedUrl.searchParams.delete('autoRemix');
        cleanedUrl.searchParams.delete('remixTemplate');
        cleanedUrl.searchParams.delete('remixTitle');
        cleanedUrl.searchParams.delete('remixPrompt');
        cleanedUrl.searchParams.delete('remixModel');
        window.history.replaceState({}, '', cleanedUrl.toString());
      };

      try {
        let attachments: ChatAttachment[] | undefined;
        if (slug) {
          const authHeaders = sessionAccessToken
            ? { Authorization: `Bearer ${sessionAccessToken}` }
            : undefined;

          const manifestResponse = await fetch(
            `/api/marketplace/${encodeURIComponent(slug)}/manifest`,
            { headers: authHeaders, cache: 'no-store' }
          );
          const manifestPayload = (await manifestResponse.json().catch(() => null)) as
            | null
            | TemplateManifest
            | { error?: string };

          if (manifestResponse.ok && manifestPayload && 'files' in manifestPayload) {
            const manifest = manifestPayload as TemplateManifest;
            const entryPath = String(manifest.entryPath || '').trim();
            const templateUrl = `/marketplace/${slug}`;
            const metadataLines = [
              `Template: ${title}`,
              `Slug: ${slug}`,
              `URL: ${templateUrl}`,
              entryPath ? `Entry: ${entryPath}` : '',
            ].filter(Boolean);

            let body = metadataLines.join('\n');
            if (entryPath) {
              const fileResponse = await fetch(
                `/api/marketplace/${encodeURIComponent(slug)}/file?path=${encodeURIComponent(entryPath)}`,
                { headers: authHeaders, cache: 'no-store' }
              );
              const filePayload = (await fileResponse.json().catch(() => null)) as
                | null
                | { content?: string; binary?: boolean };
              const entryCode = filePayload?.binary ? '' : String(filePayload?.content || '');
              if (fileResponse.ok && entryCode) {
                const maxChars = Math.max(200, getPromptLimits().maxContextLength - body.length - 120);
                const snippet = truncateReferenceText(entryCode, maxChars);
                body += `\n\nEntry Source (${entryPath}):\n\`\`\`html\n${snippet}\n\`\`\``;
              }
            }

            const text = truncateReferenceText(body, getPromptLimits().maxContextLength);
            const attachmentName = entryPath
              ? entryPath.split('/').filter(Boolean).pop() || `${slug}.html`
              : `${slug}.txt`;
            attachments = [{
              id: typeof crypto?.randomUUID === 'function'
                ? crypto.randomUUID()
                : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
              name: attachmentName,
              mimeType: 'text/plain',
              size: utf8ByteLength(text),
              url: templateUrl,
              kind: 'file',
              text,
              ref: { type: 'template', id: slug, url: templateUrl },
            }];
          }
        }

        await handleSendMessage(adaptMessage, attachments);
      } catch {
        await handleSendMessage(adaptMessage);
      } finally {
        if (isMountedRef.current) {
          clearUrlState();
          setPendingTemplateAdapt(null);
        }
      }
    };

    void run();
  }, [
    allModels,
    authLoading,
    currentProject,
    currentProjectId,
    handleSendMessage,
    isAuthenticated,
    isLoading,
    isMountedRef,
    pendingTemplateAdapt,
    selectedModel.id,
    sessionAccessToken,
    setPendingTemplateAdapt,
    setSelectedModel,
  ]);
}
