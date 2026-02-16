import { useCallback } from 'react';
import type { CmsField, CmsFieldType } from './useCmsCollectionDetails';
import { moveArrayItem } from '../lib/app-cms-helpers';

type UseCmsFieldsFlowArgs = {
  cmsFields: CmsField[];
  selectedCollectionId: string | null;
  newFieldName: string;
  newFieldType: CmsFieldType;
  editingFieldId: string | null;
  editingFieldName: string;
  editingFieldType: CmsFieldType;
  ensureCmsEditorAccess: () => boolean;
  reorderCmsFields: (orderedFieldIds: string[]) => Promise<void>;
  createCmsField: (input: { name: string; fieldType: CmsFieldType; isRequired?: boolean }) => Promise<CmsField>;
  updateCmsField: (fieldId: string, input: { name?: string; fieldType?: CmsFieldType; isRequired?: boolean }) => Promise<CmsField>;
  deleteCmsField: (fieldId: string) => Promise<void>;
  setIsReorderingFields: (value: boolean) => void;
  setHeaderMenuError: (value: string | null) => void;
  setEditingFieldId: (value: string | null) => void;
  setEditingFieldName: (value: string) => void;
  setEditingFieldType: (value: CmsFieldType) => void;
  setShowCreateFieldInput: (value: boolean) => void;
  setPendingFieldId: (value: string | null) => void;
  setNewFieldName: (value: string) => void;
  setNewFieldType: (value: CmsFieldType) => void;
};

export function useCmsFieldsFlow({
  cmsFields,
  selectedCollectionId,
  newFieldName,
  newFieldType,
  editingFieldId,
  editingFieldName,
  editingFieldType,
  ensureCmsEditorAccess,
  reorderCmsFields,
  createCmsField,
  updateCmsField,
  deleteCmsField,
  setIsReorderingFields,
  setHeaderMenuError,
  setEditingFieldId,
  setEditingFieldName,
  setEditingFieldType,
  setShowCreateFieldInput,
  setPendingFieldId,
  setNewFieldName,
  setNewFieldType,
}: UseCmsFieldsFlowArgs) {
  const handleMoveField = useCallback(async (fieldId: string, direction: -1 | 1) => {
    if (!ensureCmsEditorAccess()) return;
    const id = String(fieldId || '').trim();
    if (!id) return;
    const fromIndex = cmsFields.findIndex((field) => field.id === id);
    if (fromIndex < 0) return;
    const toIndex = fromIndex + direction;
    if (toIndex < 0 || toIndex >= cmsFields.length) return;

    const reordered = moveArrayItem(cmsFields, fromIndex, toIndex);
    const orderedIds = reordered.map((field) => field.id);
    setIsReorderingFields(true);
    try {
      await reorderCmsFields(orderedIds);
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to reorder fields.';
      setHeaderMenuError(message);
    } finally {
      setIsReorderingFields(false);
    }
  }, [cmsFields, ensureCmsEditorAccess, reorderCmsFields, setHeaderMenuError, setIsReorderingFields]);

  const handleStartEditField = useCallback((fieldId: string) => {
    if (!ensureCmsEditorAccess()) return;
    const id = String(fieldId || '').trim();
    if (!id) return;
    const field = cmsFields.find((entry) => entry.id === id);
    if (!field) return;
    setEditingFieldId(id);
    setEditingFieldName(field.name);
    setEditingFieldType(field.fieldType);
    setShowCreateFieldInput(false);
    setHeaderMenuError(null);
  }, [
    cmsFields,
    ensureCmsEditorAccess,
    setEditingFieldId,
    setEditingFieldName,
    setEditingFieldType,
    setHeaderMenuError,
    setShowCreateFieldInput,
  ]);

  const handleCancelEditField = useCallback(() => {
    setEditingFieldId(null);
    setEditingFieldName('');
    setEditingFieldType('text');
  }, [setEditingFieldId, setEditingFieldName, setEditingFieldType]);

  const handleSaveFieldEdit = useCallback(async () => {
    if (!ensureCmsEditorAccess()) return;
    const id = String(editingFieldId || '').trim();
    if (!id) return;
    const name = String(editingFieldName || '').trim();
    if (!name) {
      setHeaderMenuError('Field name is required.');
      return;
    }

    setPendingFieldId(id);
    try {
      await updateCmsField(id, {
        name,
        fieldType: editingFieldType,
      });
      setEditingFieldId(null);
      setEditingFieldName('');
      setEditingFieldType('text');
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to update field.';
      setHeaderMenuError(message);
    } finally {
      setPendingFieldId(null);
    }
  }, [
    editingFieldId,
    editingFieldName,
    editingFieldType,
    ensureCmsEditorAccess,
    setEditingFieldId,
    setEditingFieldName,
    setEditingFieldType,
    setHeaderMenuError,
    setPendingFieldId,
    updateCmsField,
  ]);

  const handleDeleteField = useCallback(async (fieldId: string) => {
    if (!ensureCmsEditorAccess()) return;
    const id = String(fieldId || '').trim();
    if (!id) return;
    if (!window.confirm('Delete this field?')) return;

    setPendingFieldId(id);
    try {
      await deleteCmsField(id);
      if (editingFieldId === id) {
        setEditingFieldId(null);
        setEditingFieldName('');
        setEditingFieldType('text');
      }
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to delete field.';
      setHeaderMenuError(message);
    } finally {
      setPendingFieldId(null);
    }
  }, [
    deleteCmsField,
    editingFieldId,
    ensureCmsEditorAccess,
    setEditingFieldId,
    setEditingFieldName,
    setEditingFieldType,
    setHeaderMenuError,
    setPendingFieldId,
  ]);

  const handleCreateField = useCallback(async () => {
    if (!ensureCmsEditorAccess()) return;
    if (!selectedCollectionId) {
      setHeaderMenuError('Choose a collection first.');
      return;
    }
    const trimmed = String(newFieldName || '').trim();
    if (!trimmed) {
      setHeaderMenuError('Enter a field name.');
      return;
    }
    try {
      await createCmsField({
        name: trimmed,
        fieldType: newFieldType,
        isRequired: false,
      });
      setEditingFieldId(null);
      setEditingFieldName('');
      setEditingFieldType('text');
      setShowCreateFieldInput(false);
      setNewFieldName('');
      setNewFieldType('text');
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to create field.';
      setHeaderMenuError(message);
    }
  }, [
    createCmsField,
    ensureCmsEditorAccess,
    newFieldName,
    newFieldType,
    selectedCollectionId,
    setEditingFieldId,
    setEditingFieldName,
    setEditingFieldType,
    setHeaderMenuError,
    setNewFieldName,
    setNewFieldType,
    setShowCreateFieldInput,
  ]);

  return {
    handleCancelEditField,
    handleCreateField,
    handleDeleteField,
    handleMoveField,
    handleSaveFieldEdit,
    handleStartEditField,
  };
}
