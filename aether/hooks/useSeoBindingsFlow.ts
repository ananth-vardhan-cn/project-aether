import { useCallback } from 'react';
import type { ProjectPage } from './useProjectPages';

type SeoBindingKey =
  | 'seoCmsTitleField'
  | 'seoCmsDescriptionField'
  | 'seoCmsKeywordsField'
  | 'seoCmsImageField';

type UseSeoBindingsFlowArgs = {
  selectedProjectPage: ProjectPage | null;
  updatePageSeoBindings: (
    pageId: string,
    updates: {
      seoCmsTitleField?: string | null;
      seoCmsDescriptionField?: string | null;
      seoCmsKeywordsField?: string | null;
      seoCmsImageField?: string | null;
      cmsItemSlug?: string | null;
    }
  ) => Promise<void>;
  setIsSavingSeoBindings: (value: boolean) => void;
  setHeaderMenuError: (value: string | null) => void;
};

export function useSeoBindingsFlow({
  selectedProjectPage,
  updatePageSeoBindings,
  setIsSavingSeoBindings,
  setHeaderMenuError,
}: UseSeoBindingsFlowArgs) {
  const handleUpdateSeoBinding = useCallback(async (binding: SeoBindingKey, value: string) => {
    if (!selectedProjectPage) return;
    setIsSavingSeoBindings(true);
    try {
      const payload = {
        seoCmsTitleField:
          binding === 'seoCmsTitleField'
            ? (value || null)
            : selectedProjectPage.seoCmsTitleField,
        seoCmsDescriptionField:
          binding === 'seoCmsDescriptionField'
            ? (value || null)
            : selectedProjectPage.seoCmsDescriptionField,
        seoCmsKeywordsField:
          binding === 'seoCmsKeywordsField'
            ? (value || null)
            : selectedProjectPage.seoCmsKeywordsField,
        seoCmsImageField:
          binding === 'seoCmsImageField'
            ? (value || null)
            : selectedProjectPage.seoCmsImageField,
        cmsItemSlug: selectedProjectPage.cmsItemSlug,
      };
      await updatePageSeoBindings(selectedProjectPage.id, payload);
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to update SEO binding.';
      setHeaderMenuError(message);
    } finally {
      setIsSavingSeoBindings(false);
    }
  }, [selectedProjectPage, setHeaderMenuError, setIsSavingSeoBindings, updatePageSeoBindings]);

  const handleUpdateDynamicItemSlug = useCallback(async (value: string) => {
    if (!selectedProjectPage) return;
    setIsSavingSeoBindings(true);
    try {
      await updatePageSeoBindings(selectedProjectPage.id, {
        seoCmsTitleField: selectedProjectPage.seoCmsTitleField,
        seoCmsDescriptionField: selectedProjectPage.seoCmsDescriptionField,
        seoCmsKeywordsField: selectedProjectPage.seoCmsKeywordsField,
        seoCmsImageField: selectedProjectPage.seoCmsImageField,
        cmsItemSlug: value || null,
      });
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to update dynamic item slug.';
      setHeaderMenuError(message);
    } finally {
      setIsSavingSeoBindings(false);
    }
  }, [selectedProjectPage, setHeaderMenuError, setIsSavingSeoBindings, updatePageSeoBindings]);

  return {
    handleUpdateDynamicItemSlug,
    handleUpdateSeoBinding,
  };
}
