import { useCallback, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type CmsFieldType =
    | 'text'
    | 'richtext'
    | 'image'
    | 'number'
    | 'date'
    | 'url'
    | 'boolean'
    | 'select'
    | 'icon'
    | 'link';

export type CmsField = {
    id: string;
    collectionId: string;
    name: string;
    slug: string;
    fieldType: CmsFieldType;
    options: Record<string, unknown>;
    isRequired: boolean;
    sortOrder: number;
    createdAt: string;
    updatedAt: string;
};

export type CmsItem = {
    id: string;
    collectionId: string;
    data: Record<string, unknown>;
    isPublished: boolean;
    createdAt: string;
    updatedAt: string;
};

type CreateCmsFieldInput = {
    name: string;
    fieldType: CmsFieldType;
    isRequired?: boolean;
    options?: Record<string, unknown>;
};

type UpdateCmsFieldInput = {
    name?: string;
    fieldType?: CmsFieldType;
    isRequired?: boolean;
    options?: Record<string, unknown>;
};

type CreateCmsItemInput = {
    title?: string;
    isPublished?: boolean;
};

type UseCmsCollectionDetailsResult = {
    fields: CmsField[];
    items: CmsItem[];
    loading: boolean;
    error: string | null;
    refresh: () => Promise<void>;
    createField: (input: CreateCmsFieldInput) => Promise<CmsField>;
    updateField: (fieldId: string, input: UpdateCmsFieldInput) => Promise<CmsField>;
    createItem: (input?: CreateCmsItemInput) => Promise<CmsItem>;
    deleteField: (fieldId: string) => Promise<void>;
    deleteItem: (itemId: string) => Promise<void>;
    reorderFields: (orderedFieldIds: string[]) => Promise<void>;
    updateItemPublish: (itemId: string, isPublished: boolean) => Promise<void>;
    updateItemData: (itemId: string, data: Record<string, unknown>) => Promise<void>;
};

const rowToField = (row: Record<string, unknown>): CmsField => ({
    id: String(row.id || ''),
    collectionId: String(row.collection_id || ''),
    name: String(row.name || ''),
    slug: String(row.slug || ''),
    fieldType: String(row.field_type || 'text') as CmsFieldType,
    options: (row.options as Record<string, unknown>) || {},
    isRequired: Boolean(row.is_required),
    sortOrder: Number(row.sort_order || 0),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
});

const rowToItem = (row: Record<string, unknown>): CmsItem => ({
    id: String(row.id || ''),
    collectionId: String(row.collection_id || ''),
    data: (row.data as Record<string, unknown>) || {},
    isPublished: Boolean(row.is_published),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
});

const slugifyField = (input: string) => {
    const value = String(input || '')
        .toLowerCase()
        .trim()
        .replace(/\s+/g, '_')
        .replace(/[^a-z0-9_]/g, '')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '');
    return value || 'field';
};

const slugifyItem = (input: string) => {
    const value = String(input || '')
        .toLowerCase()
        .trim()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-]/g, '')
        .replace(/-+/g, '-')
        .replace(/^-+|-+$/g, '');
    return value || 'item';
};

function defaultValueForFieldType(fieldType: CmsFieldType): unknown {
    if (fieldType === 'boolean') return false;
    if (fieldType === 'number') return 0;
    return '';
}

export function useCmsCollectionDetails(collectionId: string | null, enabled = true): UseCmsCollectionDetailsResult {
    const [fields, setFields] = useState<CmsField[]>([]);
    const [items, setItems] = useState<CmsItem[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const refreshRequestIdRef = useRef(0);

    const refresh = useCallback(async () => {
        if (!enabled) return;

        const requestId = refreshRequestIdRef.current + 1;
        refreshRequestIdRef.current = requestId;

        if (!collectionId) {
            if (requestId === refreshRequestIdRef.current) {
                setFields([]);
                setItems([]);
                setLoading(false);
            }
            return;
        }
        if (!isSupabaseConfigured) {
            if (requestId === refreshRequestIdRef.current) {
                setFields([]);
                setItems([]);
                setLoading(false);
                setError(null);
            }
            return;
        }

        if (requestId === refreshRequestIdRef.current) {
            setLoading(true);
            setError(null);
        }
        try {
            const [fieldsResult, itemsResult] = await Promise.all([
                supabase
                    .from('cms_fields')
                    .select('id, collection_id, name, slug, field_type, options, is_required, sort_order, created_at, updated_at')
                    .eq('collection_id', collectionId)
                    .order('sort_order', { ascending: true }),
                supabase
                    .from('cms_items')
                    .select('id, collection_id, data, is_published, created_at, updated_at')
                    .eq('collection_id', collectionId)
                    .order('updated_at', { ascending: false }),
            ]);

            if (fieldsResult.error) throw fieldsResult.error;
            if (itemsResult.error) throw itemsResult.error;

            const fieldRows = (fieldsResult.data || []) as Array<Record<string, unknown>>;
            const itemRows = (itemsResult.data || []) as Array<Record<string, unknown>>;
            if (requestId === refreshRequestIdRef.current) {
                setFields(fieldRows.map(rowToField));
                setItems(itemRows.map(rowToItem));
            }
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Failed to load CMS details.';
            if (requestId === refreshRequestIdRef.current) {
                setError(message);
            }
        } finally {
            if (requestId === refreshRequestIdRef.current) {
                setLoading(false);
            }
        }
    }, [collectionId, enabled]);

    useEffect(() => {
        refresh();
    }, [refresh]);

    const createField = useCallback(async (input: CreateCmsFieldInput) => {
        if (!collectionId) throw new Error('Select a collection first.');
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');

        const name = String(input.name || '').trim();
        if (!name) throw new Error('Field name is required.');

        const fieldType = input.fieldType || 'text';
        const sortOrder = fields.length ? Math.max(...fields.map((field) => field.sortOrder)) + 1 : 0;
        const slug = slugifyField(name);

        const { data, error: insertError } = await supabase
            .from('cms_fields')
            .insert({
                collection_id: collectionId,
                name,
                slug,
                field_type: fieldType,
                options: input.options || {},
                is_required: Boolean(input.isRequired),
                sort_order: sortOrder,
            })
            .select('id, collection_id, name, slug, field_type, options, is_required, sort_order, created_at, updated_at')
            .single();

        if (insertError) throw insertError;
        const created = rowToField((data || {}) as Record<string, unknown>);
        setFields((prev) => [...prev, created].sort((a, b) => a.sortOrder - b.sortOrder));
        return created;
    }, [collectionId, fields]);

    const updateField = useCallback(async (fieldId: string, input: UpdateCmsFieldInput) => {
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');
        const id = String(fieldId || '').trim();
        if (!id) throw new Error('Field id is required.');

        const existing = fields.find((field) => field.id === id);
        if (!existing) throw new Error('Field not found.');

        const updates: Record<string, unknown> = {};
        if (input.name !== undefined) {
            const name = String(input.name || '').trim();
            if (!name) throw new Error('Field name is required.');
            updates.name = name;
        }
        if (input.fieldType !== undefined) updates.field_type = input.fieldType;
        if (input.isRequired !== undefined) updates.is_required = Boolean(input.isRequired);
        if (input.options !== undefined) updates.options = input.options;
        if (Object.keys(updates).length === 0) return existing;

        const { data, error: updateError } = await supabase
            .from('cms_fields')
            .update(updates)
            .eq('id', id)
            .select('id, collection_id, name, slug, field_type, options, is_required, sort_order, created_at, updated_at')
            .single();

        if (updateError) throw updateError;
        const updated = rowToField((data || {}) as Record<string, unknown>);
        setFields((prev) => prev.map((field) => (field.id === id ? updated : field)));
        return updated;
    }, [fields]);

    const createItem = useCallback(async (input?: CreateCmsItemInput) => {
        if (!collectionId) throw new Error('Select a collection first.');
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');

        const initialData: Record<string, unknown> = {};
        for (const field of fields) {
            initialData[field.slug] = defaultValueForFieldType(field.fieldType);
        }

        const title = String(input?.title || '').trim();
        if (title) {
            const titleField = fields.find((field) => field.slug === 'title');
            const slugField = fields.find((field) => field.slug === 'slug');
            if (titleField) initialData[titleField.slug] = title;
            if (slugField) initialData[slugField.slug] = slugifyItem(title);
        }

        const { data, error: insertError } = await supabase
            .from('cms_items')
            .insert({
                collection_id: collectionId,
                data: initialData,
                is_published: Boolean(input?.isPublished),
            })
            .select('id, collection_id, data, is_published, created_at, updated_at')
            .single();

        if (insertError) throw insertError;
        const created = rowToItem((data || {}) as Record<string, unknown>);
        setItems((prev) => [created, ...prev]);
        return created;
    }, [collectionId, fields]);

    const deleteField = useCallback(async (fieldId: string) => {
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');
        const id = String(fieldId || '').trim();
        if (!id) return;

        const { error: deleteError } = await supabase
            .from('cms_fields')
            .delete()
            .eq('id', id);
        if (deleteError) throw deleteError;

        setFields((prev) => prev.filter((field) => field.id !== id));
    }, []);

    const deleteItem = useCallback(async (itemId: string) => {
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');
        const id = String(itemId || '').trim();
        if (!id) return;

        const { error: deleteError } = await supabase
            .from('cms_items')
            .delete()
            .eq('id', id);
        if (deleteError) throw deleteError;

        setItems((prev) => prev.filter((item) => item.id !== id));
    }, []);

    const reorderFields = useCallback(async (orderedFieldIds: string[]) => {
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');
        const ids = orderedFieldIds
            .map((fieldId) => String(fieldId || '').trim())
            .filter(Boolean);
        if (ids.length === 0) return;

        const updates = ids.map((id, index) =>
            supabase
                .from('cms_fields')
                .update({ sort_order: index })
                .eq('id', id)
        );

        const results = await Promise.all(updates);
        const firstError = results.find((result) => result.error)?.error;
        if (firstError) throw firstError;

        setFields((prev) => {
            const map = new Map(prev.map((field) => [field.id, field]));
            return ids
                .map((id, index) => {
                    const field = map.get(id);
                    if (!field) return null;
                    return { ...field, sortOrder: index };
                })
                .filter((field): field is CmsField => Boolean(field));
        });
    }, []);

    const updateItemPublish = useCallback(async (itemId: string, isPublished: boolean) => {
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');
        const id = String(itemId || '').trim();
        if (!id) return;

        const { error: updateError } = await supabase
            .from('cms_items')
            .update({ is_published: isPublished })
            .eq('id', id);
        if (updateError) throw updateError;

        setItems((prev) => prev.map((item) => (item.id === id ? { ...item, isPublished } : item)));
    }, []);

    const updateItemData = useCallback(async (itemId: string, data: Record<string, unknown>) => {
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');
        const id = String(itemId || '').trim();
        if (!id) return;

        const { error: updateError } = await supabase
            .from('cms_items')
            .update({ data })
            .eq('id', id);
        if (updateError) throw updateError;

        setItems((prev) => prev.map((item) => (item.id === id ? { ...item, data } : item)));
    }, []);

    return {
        fields,
        items,
        loading,
        error,
        refresh,
        createField,
        updateField,
        createItem,
        deleteField,
        deleteItem,
        reorderFields,
        updateItemPublish,
        updateItemData,
    };
}
