import { useCallback } from 'react';

type UseCmsCollectionCrudFlowArgs = {
  cmsCollectionsCount: number;
  newCollectionName: string;
  editingCollectionId: string | null;
  collectionRenameName: string;
  selectedCollectionId: string | null;
  ensureCmsEditorAccess: () => boolean;
  createCmsCollection: (name: string) => Promise<{ name: string }>;
  updateCmsCollection: (collectionId: string, name: string) => Promise<unknown>;
  deleteCmsCollection: (collectionId: string) => Promise<void>;
  setHeaderMenuError: (value: string | null) => void;
  setShowCreateCollectionInput: (value: boolean) => void;
  setNewCollectionName: (value: string) => void;
  setSelectedCollectionId: (value: string | null) => void;
  setCollectionSearchQuery: (value: string) => void;
  setShowCreateFieldInput: (value: boolean) => void;
  setShowCreateItemInput: (value: boolean) => void;
  setEditingCollectionId: (value: string | null) => void;
  setCollectionRenameName: (value: string) => void;
  setPendingCollectionId: (value: string | null) => void;
};

export function useCmsCollectionCrudFlow({
  cmsCollectionsCount,
  newCollectionName,
  editingCollectionId,
  collectionRenameName,
  selectedCollectionId,
  ensureCmsEditorAccess,
  createCmsCollection,
  updateCmsCollection,
  deleteCmsCollection,
  setHeaderMenuError,
  setShowCreateCollectionInput,
  setNewCollectionName,
  setSelectedCollectionId,
  setCollectionSearchQuery,
  setShowCreateFieldInput,
  setShowCreateItemInput,
  setEditingCollectionId,
  setCollectionRenameName,
  setPendingCollectionId,
}: UseCmsCollectionCrudFlowArgs) {
  const handleCreateCollection = useCallback(async () => {
    if (!ensureCmsEditorAccess()) return;
    if (cmsCollectionsCount >= 1) {
      setHeaderMenuError('Create up to 1 collection and 100 items. Upgrade for more.');
      return;
    }
    const trimmed = String(newCollectionName || '').trim();
    if (!trimmed) {
      setHeaderMenuError('Enter a collection name.');
      return;
    }
    try {
      const created = await createCmsCollection(trimmed);
      setShowCreateCollectionInput(false);
      setNewCollectionName('');
      setSelectedCollectionId(null);
      setCollectionSearchQuery(created.name);
      setShowCreateFieldInput(false);
      setShowCreateItemInput(false);
      setEditingCollectionId(null);
      setCollectionRenameName('');
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to create collection.';
      setHeaderMenuError(message);
    }
  }, [
    cmsCollectionsCount,
    createCmsCollection,
    ensureCmsEditorAccess,
    newCollectionName,
    setCollectionRenameName,
    setCollectionSearchQuery,
    setEditingCollectionId,
    setHeaderMenuError,
    setNewCollectionName,
    setSelectedCollectionId,
    setShowCreateCollectionInput,
    setShowCreateFieldInput,
    setShowCreateItemInput,
  ]);

  const handleStartRenameCollection = useCallback((collectionId: string, currentName: string) => {
    if (!ensureCmsEditorAccess()) return;
    setEditingCollectionId(collectionId);
    setCollectionRenameName(String(currentName || '').trim());
    setShowCreateCollectionInput(false);
    setHeaderMenuError(null);
  }, [
    ensureCmsEditorAccess,
    setEditingCollectionId,
    setHeaderMenuError,
    setCollectionRenameName,
    setShowCreateCollectionInput,
  ]);

  const handleConfirmRenameCollection = useCallback(async () => {
    if (!ensureCmsEditorAccess()) return;
    const collectionId = String(editingCollectionId || '').trim();
    if (!collectionId) return;
    const nextName = String(collectionRenameName || '').trim();
    if (!nextName) {
      setHeaderMenuError('Collection name is required.');
      return;
    }
    setPendingCollectionId(collectionId);
    try {
      await updateCmsCollection(collectionId, nextName);
      setEditingCollectionId(null);
      setCollectionRenameName('');
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to rename collection.';
      setHeaderMenuError(message);
    } finally {
      setPendingCollectionId(null);
    }
  }, [
    collectionRenameName,
    editingCollectionId,
    ensureCmsEditorAccess,
    setEditingCollectionId,
    setHeaderMenuError,
    setCollectionRenameName,
    setPendingCollectionId,
    updateCmsCollection,
  ]);

  const handleDeleteCollection = useCallback(async (collectionId: string, collectionName: string) => {
    if (!ensureCmsEditorAccess()) return;
    const id = String(collectionId || '').trim();
    if (!id) return;
    if (!window.confirm(`Delete collection "${collectionName}"?`)) return;
    setPendingCollectionId(id);
    try {
      await deleteCmsCollection(id);
      if (selectedCollectionId === id) {
        setSelectedCollectionId(null);
      }
      if (editingCollectionId === id) {
        setEditingCollectionId(null);
        setCollectionRenameName('');
      }
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to delete collection.';
      setHeaderMenuError(message);
    } finally {
      setPendingCollectionId(null);
    }
  }, [
    deleteCmsCollection,
    editingCollectionId,
    ensureCmsEditorAccess,
    selectedCollectionId,
    setEditingCollectionId,
    setHeaderMenuError,
    setCollectionRenameName,
    setPendingCollectionId,
    setSelectedCollectionId,
  ]);

  return {
    handleConfirmRenameCollection,
    handleCreateCollection,
    handleDeleteCollection,
    handleStartRenameCollection,
  };
}
