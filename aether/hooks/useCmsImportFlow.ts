import { useCallback, useMemo, useRef, useState } from 'react';
import type { CmsCollection } from './useCmsCollections';
import type { CmsFieldType } from './useCmsCollectionDetails';
import {
  CMS_ITEM_LIMIT,
  coerceImportedValue,
  IMPORT_PREVIEW_ROW_LIMIT,
  inferCmsFieldTypeFromValues,
  parseCmsImportPreview,
  slugifyItemValue,
  type CmsImportPreview,
  type CmsImportPreviewSource,
} from '../lib/app-cms-helpers';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

type CmsImportSource = 'google_sheets' | 'notion_document';
type CmsImportTarget = 'new_collection' | 'existing_collection';
type CmsImportStep = 'form' | 'preview';

type UseCmsImportFlowArgs = {
  cmsCollections: CmsCollection[];
  currentProjectId: string | null;
  selectedCollectionId: string | null;
  canEditCms: boolean;
  createCmsCollection: (name: string) => Promise<CmsCollection>;
  refreshCmsCollections: () => Promise<void>;
  refreshCmsCollectionDetails: () => Promise<void>;
  setSelectedCollectionId: (collectionId: string | null) => void;
  setCollectionPanelView: (view: 'items' | 'fields') => void;
  setCollectionSearchQuery: (value: string) => void;
  setHeaderMenuError: (value: string | null) => void;
};

export function useCmsImportFlow({
  cmsCollections,
  currentProjectId,
  selectedCollectionId,
  canEditCms,
  createCmsCollection,
  refreshCmsCollections,
  refreshCmsCollectionDetails,
  setSelectedCollectionId,
  setCollectionPanelView,
  setCollectionSearchQuery,
  setHeaderMenuError,
}: UseCmsImportFlowArgs) {
  const [showCmsImportModal, setShowCmsImportModal] = useState(false);
  const [cmsImportSource, setCmsImportSource] = useState<CmsImportSource>('google_sheets');
  const [cmsImportLink, setCmsImportLink] = useState('');
  const [cmsImportData, setCmsImportData] = useState('');
  const [cmsImportFirstRowHeader, setCmsImportFirstRowHeader] = useState(true);
  const [cmsImportTarget, setCmsImportTarget] = useState<CmsImportTarget>('new_collection');
  const [cmsImportCollectionName, setCmsImportCollectionName] = useState('');
  const [cmsImportExistingCollectionId, setCmsImportExistingCollectionId] = useState('');
  const [cmsImportError, setCmsImportError] = useState<string | null>(null);
  const [cmsImportStep, setCmsImportStep] = useState<CmsImportStep>('form');
  const [cmsImportPreview, setCmsImportPreview] = useState<CmsImportPreview | null>(null);
  const [cmsImportPreviewSource, setCmsImportPreviewSource] = useState<CmsImportPreviewSource | null>(null);
  const [isCmsImporting, setIsCmsImporting] = useState(false);
  const [isCmsImportFetching, setIsCmsImportFetching] = useState(false);
  const previewRequestIdRef = useRef(0);
  const previewAbortRef = useRef<AbortController | null>(null);

  const canPreviewCmsImport = useMemo(() => {
    const hasData = String(cmsImportData || '').trim().length > 0;
    const hasLink = String(cmsImportLink || '').trim().length > 0;
    const hasTarget = cmsImportTarget === 'new_collection'
      ? String(cmsImportCollectionName || '').trim().length > 0
      : String(cmsImportExistingCollectionId || '').trim().length > 0;
    return (hasData || hasLink) && hasTarget;
  }, [cmsImportCollectionName, cmsImportData, cmsImportExistingCollectionId, cmsImportLink, cmsImportTarget]);

  const cmsImportPreviewRows = useMemo(
    () => (cmsImportPreview ? cmsImportPreview.rows.slice(0, IMPORT_PREVIEW_ROW_LIMIT) : []),
    [cmsImportPreview]
  );

  const fetchCmsImportDataFromLink = useCallback(async (signal?: AbortSignal) => {
    const link = String(cmsImportLink || '').trim();
    if (!link) throw new Error('Add an import link or paste data.');

    const response = await fetch('/api/cms/import-source', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        source: cmsImportSource,
        link,
      }),
    });
    const payload = (await response.json().catch(() => null)) as null | {
      data?: string;
      error?: string;
    };
    if (!response.ok) {
      throw new Error(String(payload?.error || `Failed to fetch import source (${response.status}).`));
    }
    const data = String(payload?.data || '').trim();
    if (!data) throw new Error('Import source returned empty content.');
    return data;
  }, [cmsImportLink, cmsImportSource]);

  const handlePreviewCmsImport = useCallback(async () => {
    if (!canPreviewCmsImport) {
      setCmsImportError('Add import data (or a source link) and choose a target collection first.');
      return;
    }

    previewAbortRef.current?.abort();
    const controller = new AbortController();
    previewAbortRef.current = controller;
    const requestId = previewRequestIdRef.current + 1;
    previewRequestIdRef.current = requestId;

    setIsCmsImportFetching(true);
    try {
      const pasted = String(cmsImportData || '').trim();
      const previewSource: CmsImportPreviewSource = pasted ? 'paste' : 'link';
      const importText = pasted || (await fetchCmsImportDataFromLink(controller.signal));
      if (controller.signal.aborted || requestId !== previewRequestIdRef.current) return;
      if (!pasted) {
        setCmsImportData(importText);
      }

      const preview = parseCmsImportPreview(importText, cmsImportFirstRowHeader);
      if (controller.signal.aborted || requestId !== previewRequestIdRef.current) return;
      setCmsImportPreview(preview);
      setCmsImportPreviewSource(previewSource);
      setCmsImportStep('preview');
      setCmsImportError(null);
    } catch (err: unknown) {
      if (controller.signal.aborted || requestId !== previewRequestIdRef.current) return;
      const message = err instanceof Error ? err.message : 'Failed to parse import data.';
      setCmsImportError(message);
      setCmsImportStep('form');
      setCmsImportPreview(null);
      setCmsImportPreviewSource(null);
    } finally {
      if (requestId === previewRequestIdRef.current) {
        setIsCmsImportFetching(false);
      }
    }
  }, [canPreviewCmsImport, cmsImportData, cmsImportFirstRowHeader, fetchCmsImportDataFromLink]);

  const handleConfirmCmsImport = useCallback(async () => {
    if (!canEditCms) {
      setHeaderMenuError('Editor access is required for this CMS action.');
      setCmsImportError('Editor access is required for import.');
      return;
    }
    if (!currentProjectId) {
      setCmsImportError('Select a project before importing CMS data.');
      return;
    }
    if (!isSupabaseConfigured) {
      setCmsImportError('Supabase is not configured.');
      return;
    }
    if (!cmsImportPreview) {
      setCmsImportError('Preview your import before confirming.');
      return;
    }

    setIsCmsImporting(true);
    setCmsImportError(null);
    try {
      let targetCollectionId = '';
      let targetCollectionName = '';

      if (cmsImportTarget === 'new_collection') {
        if (cmsCollections.length >= 1) {
          throw new Error('Create up to 1 collection and 100 items. Upgrade for more.');
        }
        const name = String(cmsImportCollectionName || '').trim();
        if (!name) throw new Error('Collection name is required.');
        const created = await createCmsCollection(name);
        targetCollectionId = created.id;
        targetCollectionName = created.name;
      } else {
        targetCollectionId = String(cmsImportExistingCollectionId || '').trim();
        if (!targetCollectionId) throw new Error('Select an existing collection.');
        const match = cmsCollections.find((collection) => collection.id === targetCollectionId);
        targetCollectionName = match?.name || '';
      }

      const { count: existingCount, error: countError } = await supabase
        .from('cms_items')
        .select('id', { count: 'exact', head: true })
        .eq('collection_id', targetCollectionId);
      if (countError) throw countError;

      const totalAfterImport = Number(existingCount || 0) + cmsImportPreview.rowCount;
      if (totalAfterImport > CMS_ITEM_LIMIT) {
        throw new Error(`Import exceeds 100 items limit (${totalAfterImport}).`);
      }

      const { data: fieldsData, error: fieldsError } = await supabase
        .from('cms_fields')
        .select('id, name, slug, field_type, sort_order')
        .eq('collection_id', targetCollectionId)
        .order('sort_order', { ascending: true });
      if (fieldsError) throw fieldsError;

      type ImportedFieldMeta = { id: string; slug: string; fieldType: CmsFieldType; sortOrder: number };
      const fieldMetaBySlug = new Map<string, ImportedFieldMeta>();
      let maxSortOrder = -1;
      for (const row of (fieldsData || []) as Array<Record<string, unknown>>) {
        const slug = String(row.slug || '').trim();
        if (!slug) continue;
        const meta: ImportedFieldMeta = {
          id: String(row.id || ''),
          slug,
          fieldType: String(row.field_type || 'text') as CmsFieldType,
          sortOrder: Number(row.sort_order || 0),
        };
        fieldMetaBySlug.set(slug, meta);
        maxSortOrder = Math.max(maxSortOrder, meta.sortOrder);
      }

      const missingHeaders = cmsImportPreview.headers.filter((header) => !fieldMetaBySlug.has(header.key));
      if (missingHeaders.length > 0) {
        const fieldInserts = missingHeaders.map((header, index) => ({
          collection_id: targetCollectionId,
          name: header.label || header.key,
          slug: header.key,
          field_type: inferCmsFieldTypeFromValues(cmsImportPreview.rows.map((row) => row[header.key] || '')),
          options: {},
          is_required: false,
          sort_order: maxSortOrder + index + 1,
        }));
        const { data: insertedFields, error: insertFieldsError } = await supabase
          .from('cms_fields')
          .insert(fieldInserts)
          .select('id, slug, field_type, sort_order');
        if (insertFieldsError) throw insertFieldsError;

        for (const row of (insertedFields || []) as Array<Record<string, unknown>>) {
          const slug = String(row.slug || '').trim();
          if (!slug) continue;
          fieldMetaBySlug.set(slug, {
            id: String(row.id || ''),
            slug,
            fieldType: String(row.field_type || 'text') as CmsFieldType,
            sortOrder: Number(row.sort_order || 0),
          });
        }
      }

      const itemInserts = cmsImportPreview.rows.map((row, rowIndex) => {
        const data: Record<string, unknown> = {};
        for (const header of cmsImportPreview.headers) {
          const field = fieldMetaBySlug.get(header.key);
          if (!field) continue;
          data[field.slug] = coerceImportedValue(field.fieldType, row[header.key] || '');
        }

        if (fieldMetaBySlug.has('title')) {
          const title = String(data.title || '').trim();
          if (!title) {
            data.title = `Item ${rowIndex + 1}`;
          }
        }
        if (fieldMetaBySlug.has('slug')) {
          const rawSlug = String(data.slug || '').trim();
          const titleSource = String(data.title || `item-${rowIndex + 1}`);
          data.slug = rawSlug || slugifyItemValue(titleSource);
        }

        return {
          collection_id: targetCollectionId,
          data,
          is_published: false,
        };
      });

      const chunkSize = 50;
      for (let index = 0; index < itemInserts.length; index += chunkSize) {
        const chunk = itemInserts.slice(index, index + chunkSize);
        const { error: insertItemsError } = await supabase
          .from('cms_items')
          .insert(chunk);
        if (insertItemsError) throw insertItemsError;
      }

      await refreshCmsCollections();
      if (selectedCollectionId === targetCollectionId) {
        await refreshCmsCollectionDetails();
      }
      setSelectedCollectionId(targetCollectionId);
      setCollectionPanelView('items');
      setCollectionSearchQuery(targetCollectionName);
      setShowCmsImportModal(false);
      setCmsImportStep('form');
      setCmsImportPreview(null);
      setCmsImportPreviewSource(null);
      setCmsImportData('');
      setCmsImportLink('');
      setCmsImportCollectionName('');
      setHeaderMenuError(null);
      setCmsImportError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to import CMS data.';
      setCmsImportError(message);
    } finally {
      setIsCmsImporting(false);
      setIsCmsImportFetching(false);
    }
  }, [
    cmsCollections,
    cmsImportCollectionName,
    cmsImportExistingCollectionId,
    cmsImportPreview,
    cmsImportTarget,
    createCmsCollection,
    currentProjectId,
    canEditCms,
    refreshCmsCollectionDetails,
    refreshCmsCollections,
    selectedCollectionId,
    setCollectionPanelView,
    setCollectionSearchQuery,
    setHeaderMenuError,
    setSelectedCollectionId,
  ]);

  const handleOpenCmsImportModal = useCallback(() => {
    setShowCmsImportModal(true);
    if (!cmsImportExistingCollectionId && cmsCollections[0]?.id) {
      setCmsImportExistingCollectionId(cmsCollections[0].id);
    }
    setCmsImportStep('form');
    setCmsImportPreview(null);
    setCmsImportPreviewSource(null);
    setIsCmsImporting(false);
    setIsCmsImportFetching(false);
    setCmsImportError(null);
  }, [cmsCollections, cmsImportExistingCollectionId]);

  const handleCloseCmsImportModal = useCallback(() => {
    previewAbortRef.current?.abort();
    setShowCmsImportModal(false);
    setCmsImportStep('form');
    setCmsImportPreview(null);
    setCmsImportPreviewSource(null);
    setIsCmsImporting(false);
    setIsCmsImportFetching(false);
    setCmsImportError(null);
  }, []);

  return {
    canPreviewCmsImport,
    cmsImportCollectionName,
    cmsImportData,
    cmsImportError,
    cmsImportExistingCollectionId,
    cmsImportFirstRowHeader,
    cmsImportLink,
    cmsImportPreview,
    cmsImportPreviewRows,
    cmsImportPreviewSource,
    cmsImportSource,
    cmsImportStep,
    cmsImportTarget,
    handleCloseCmsImportModal,
    handleConfirmCmsImport,
    handleOpenCmsImportModal,
    handlePreviewCmsImport,
    isCmsImportFetching,
    isCmsImporting,
    setCmsImportCollectionName,
    setCmsImportData,
    setCmsImportError,
    setCmsImportExistingCollectionId,
    setCmsImportFirstRowHeader,
    setCmsImportLink,
    setCmsImportPreview,
    setCmsImportPreviewSource,
    setCmsImportSource,
    setCmsImportStep,
    setCmsImportTarget,
    setIsCmsImportFetching,
    setIsCmsImporting,
    setShowCmsImportModal,
    showCmsImportModal,
  };
}
