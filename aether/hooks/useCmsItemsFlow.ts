import { useCallback, type Dispatch, type SetStateAction } from 'react';
import type { CmsField, CmsItem } from './useCmsCollectionDetails';
import { coerceCmsDraftValue } from '../lib/app-content-helpers';

type UseCmsItemsFlowArgs = {
  selectedCollectionId: string | null;
  newItemTitle: string;
  cmsFields: CmsField[];
  cmsItems: CmsItem[];
  itemDrafts: Record<string, Record<string, unknown>>;
  ensureCmsEditorAccess: () => boolean;
  createCmsItem: (input?: { title?: string; isPublished?: boolean }) => Promise<CmsItem>;
  deleteCmsItem: (itemId: string) => Promise<void>;
  updateCmsItemPublish: (itemId: string, isPublished: boolean) => Promise<void>;
  updateCmsItemData: (itemId: string, data: Record<string, unknown>) => Promise<void>;
  setHeaderMenuError: (value: string | null) => void;
  setPendingItemId: (value: string | null) => void;
  setItemDrafts: Dispatch<SetStateAction<Record<string, Record<string, unknown>>>>;
  setShowCreateItemInput: (value: boolean) => void;
  setNewItemTitle: (value: string) => void;
  setSavingItemId: (value: string | null) => void;
};

export function useCmsItemsFlow({
  selectedCollectionId,
  newItemTitle,
  cmsFields,
  cmsItems,
  itemDrafts,
  ensureCmsEditorAccess,
  createCmsItem,
  deleteCmsItem,
  updateCmsItemPublish,
  updateCmsItemData,
  setHeaderMenuError,
  setPendingItemId,
  setItemDrafts,
  setShowCreateItemInput,
  setNewItemTitle,
  setSavingItemId,
}: UseCmsItemsFlowArgs) {
  const handleDeleteItem = useCallback(async (itemId: string) => {
    if (!ensureCmsEditorAccess()) return;
    const id = String(itemId || '').trim();
    if (!id) return;
    if (!window.confirm('Delete this item?')) return;

    setPendingItemId(id);
    try {
      await deleteCmsItem(id);
      setItemDrafts((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to delete item.';
      setHeaderMenuError(message);
    } finally {
      setPendingItemId(null);
    }
  }, [deleteCmsItem, ensureCmsEditorAccess, setHeaderMenuError, setItemDrafts, setPendingItemId]);

  const handleCreateItem = useCallback(async () => {
    if (!ensureCmsEditorAccess()) return;
    if (!selectedCollectionId) {
      setHeaderMenuError('Choose a collection first.');
      return;
    }
    try {
      await createCmsItem({ title: newItemTitle });
      setShowCreateItemInput(false);
      setNewItemTitle('');
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to create item.';
      setHeaderMenuError(message);
    }
  }, [
    createCmsItem,
    ensureCmsEditorAccess,
    newItemTitle,
    selectedCollectionId,
    setHeaderMenuError,
    setNewItemTitle,
    setShowCreateItemInput,
  ]);

  const handleToggleCmsItemPublish = useCallback(async (itemId: string, nextPublished: boolean) => {
    if (!ensureCmsEditorAccess()) return;
    const id = String(itemId || '').trim();
    if (!id) return;
    setPendingItemId(id);
    try {
      await updateCmsItemPublish(id, nextPublished);
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to update item status.';
      setHeaderMenuError(message);
    } finally {
      setPendingItemId(null);
    }
  }, [ensureCmsEditorAccess, setHeaderMenuError, setPendingItemId, updateCmsItemPublish]);

  const handleCmsItemDraftChange = useCallback((itemId: string, fieldSlug: string, nextValue: unknown) => {
    const id = String(itemId || '').trim();
    const slug = String(fieldSlug || '').trim();
    if (!id || !slug) return;
    setItemDrafts((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] || {}),
        [slug]: nextValue,
      },
    }));
  }, [setItemDrafts]);

  const handleSaveCmsItem = useCallback(async (itemId: string) => {
    if (!ensureCmsEditorAccess()) return;
    const id = String(itemId || '').trim();
    if (!id) return;
    const item = cmsItems.find((entry) => entry.id === id);
    if (!item) return;

    const draftData = itemDrafts[id];
    if (!draftData) return;

    setSavingItemId(id);
    try {
      const fieldTypeBySlug = new Map(cmsFields.map((field) => [field.slug, field.fieldType] as const));
      const nextData = { ...item.data };
      for (const [slug, rawValue] of Object.entries(draftData)) {
        const fieldType = fieldTypeBySlug.get(slug) || 'text';
        nextData[slug] = coerceCmsDraftValue(fieldType, rawValue);
      }
      await updateCmsItemData(id, nextData);
      setItemDrafts((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to save item.';
      setHeaderMenuError(message);
    } finally {
      setSavingItemId(null);
    }
  }, [
    cmsFields,
    cmsItems,
    ensureCmsEditorAccess,
    itemDrafts,
    setHeaderMenuError,
    setItemDrafts,
    setSavingItemId,
    updateCmsItemData,
  ]);

  const handleCancelCmsItemDraft = useCallback((itemId: string) => {
    const id = String(itemId || '').trim();
    if (!id) return;
    setItemDrafts((prev) => {
      if (!prev[id]) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, [setItemDrafts]);

  return {
    handleCancelCmsItemDraft,
    handleCmsItemDraftChange,
    handleCreateItem,
    handleDeleteItem,
    handleSaveCmsItem,
    handleToggleCmsItemPublish,
  };
}
