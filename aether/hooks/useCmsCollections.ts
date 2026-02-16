import { useCallback, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type CmsCollection = {
    id: string;
    projectId: string;
    name: string;
    slug: string;
    createdAt: string;
    updatedAt: string;
};

type UseCmsCollectionsResult = {
    collections: CmsCollection[];
    loading: boolean;
    error: string | null;
    refreshCollections: () => Promise<void>;
    createCollection: (name: string) => Promise<CmsCollection>;
    updateCollection: (collectionId: string, name: string) => Promise<CmsCollection>;
    deleteCollection: (collectionId: string) => Promise<void>;
};

const rowToCollection = (row: Record<string, unknown>): CmsCollection => ({
    id: String(row.id || ''),
    projectId: String(row.project_id || ''),
    name: String(row.name || ''),
    slug: String(row.slug || ''),
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
});

const normalizeCollectionSlug = (input: string) => {
    const next = String(input || '')
        .toLowerCase()
        .trim()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9/_:-]/g, '')
        .replace(/-+/g, '-')
        .replace(/^[-/]+|[-/]+$/g, '');
    return next || 'collection';
};

export function useCmsCollections(projectId: string | null, enabled = true): UseCmsCollectionsResult {
    const [collections, setCollections] = useState<CmsCollection[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const refreshRequestIdRef = useRef(0);

    const refreshCollections = useCallback(async () => {
        if (!enabled) return;

        const requestId = refreshRequestIdRef.current + 1;
        refreshRequestIdRef.current = requestId;

        if (!projectId) {
            if (requestId === refreshRequestIdRef.current) {
                setCollections([]);
                setLoading(false);
            }
            return;
        }
        if (!isSupabaseConfigured) {
            if (requestId === refreshRequestIdRef.current) {
                setCollections([]);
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
            const { data, error: fetchError } = await supabase
                .from('cms_collections')
                .select('id, project_id, name, slug, created_at, updated_at')
                .eq('project_id', projectId)
                .order('updated_at', { ascending: false });
            if (fetchError) throw fetchError;
            const rows = (data || []) as Array<Record<string, unknown>>;
            if (requestId === refreshRequestIdRef.current) {
                setCollections(rows.map(rowToCollection));
            }
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Failed to load CMS collections.';
            if (requestId === refreshRequestIdRef.current) {
                setError(message);
            }
        } finally {
            if (requestId === refreshRequestIdRef.current) {
                setLoading(false);
            }
        }
    }, [enabled, projectId]);

    useEffect(() => {
        refreshCollections();
    }, [refreshCollections]);

    const createCollection = useCallback(async (name: string) => {
        if (!projectId) throw new Error('Select a project before creating a collection.');
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');

        const trimmedName = String(name || '').trim();
        if (!trimmedName) throw new Error('Collection name is required.');
        const slug = normalizeCollectionSlug(trimmedName);

        const { data, error: insertError } = await supabase
            .from('cms_collections')
            .insert({
                project_id: projectId,
                name: trimmedName,
                slug,
            })
            .select('id, project_id, name, slug, created_at, updated_at')
            .single();
        if (insertError) throw insertError;

        const created = rowToCollection((data || {}) as Record<string, unknown>);
        setCollections((prev) => [created, ...prev.filter((item) => item.id !== created.id)]);
        return created;
    }, [projectId]);

    const updateCollection = useCallback(async (collectionId: string, name: string) => {
        if (!projectId) throw new Error('Select a project before updating a collection.');
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');

        const id = String(collectionId || '').trim();
        if (!id) throw new Error('Collection id is required.');

        const trimmedName = String(name || '').trim();
        if (!trimmedName) throw new Error('Collection name is required.');
        const slug = normalizeCollectionSlug(trimmedName);

        const { data, error: updateError } = await supabase
            .from('cms_collections')
            .update({
                name: trimmedName,
                slug,
            })
            .eq('id', id)
            .eq('project_id', projectId)
            .select('id, project_id, name, slug, created_at, updated_at')
            .single();
        if (updateError) throw updateError;

        const updated = rowToCollection((data || {}) as Record<string, unknown>);
        setCollections((prev) => prev.map((item) => (item.id === id ? updated : item)));
        return updated;
    }, [projectId]);

    const deleteCollection = useCallback(async (collectionId: string) => {
        if (!projectId) throw new Error('Select a project before deleting a collection.');
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');

        const id = String(collectionId || '').trim();
        if (!id) return;

        const { error: deleteError } = await supabase
            .from('cms_collections')
            .delete()
            .eq('id', id)
            .eq('project_id', projectId);
        if (deleteError) throw deleteError;

        setCollections((prev) => prev.filter((item) => item.id !== id));
    }, [projectId]);

    return {
        collections,
        loading,
        error,
        refreshCollections,
        createCollection,
        updateCollection,
        deleteCollection,
    };
}
