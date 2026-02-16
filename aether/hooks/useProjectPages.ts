import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type ProjectPage = {
    id: string;
    projectId: string;
    name: string;
    pageSlug: string;
    code: string;
    isDynamicPage: boolean;
    cmsCollectionId: string | null;
    cmsItemSlug: string | null;
    seoCmsTitleField: string | null;
    seoCmsDescriptionField: string | null;
    seoCmsKeywordsField: string | null;
    seoCmsImageField: string | null;
    transitionType: string;
    transitionDurationMs: number;
    transitionEasing: string;
    transitionDistance: number;
    sortOrder: number;
    updatedAt: string;
};

type UpdatePageSeoBindingsInput = {
    seoCmsTitleField?: string | null;
    seoCmsDescriptionField?: string | null;
    seoCmsKeywordsField?: string | null;
    seoCmsImageField?: string | null;
    cmsItemSlug?: string | null;
};

type UpdatePageTransitionInput = {
    transitionType?: string;
    transitionDurationMs?: number;
    transitionEasing?: string;
    transitionDistance?: number;
};

type UseProjectPagesResult = {
    pages: ProjectPage[];
    loading: boolean;
    error: string | null;
    refreshPages: () => Promise<void>;
    updatePageSeoBindings: (pageId: string, updates: UpdatePageSeoBindingsInput) => Promise<void>;
    updatePageTransition: (pageId: string, updates: UpdatePageTransitionInput) => Promise<void>;
    reorderPages: (orderedPageIds: string[]) => Promise<void>;
    getPageBySlug: (slug: string) => ProjectPage | null;
};

const rowToProjectPage = (row: Record<string, unknown>): ProjectPage => ({
    id: String(row.id || ''),
    projectId: String(row.project_id || ''),
    name: String(row.name || ''),
    pageSlug: String(row.page_slug || ''),
    code: String(row.code || ''),
    isDynamicPage: Boolean(row.is_dynamic_page),
    cmsCollectionId: row.cms_collection_id ? String(row.cms_collection_id) : null,
    cmsItemSlug: row.cms_item_slug ? String(row.cms_item_slug) : null,
    seoCmsTitleField: row.seo_cms_title_field ? String(row.seo_cms_title_field) : null,
    seoCmsDescriptionField: row.seo_cms_description_field ? String(row.seo_cms_description_field) : null,
    seoCmsKeywordsField: row.seo_cms_keywords_field ? String(row.seo_cms_keywords_field) : null,
    seoCmsImageField: row.seo_cms_image_field ? String(row.seo_cms_image_field) : null,
    transitionType: row.transition_type ? String(row.transition_type) : 'Instant',
    transitionDurationMs: Number(row.transition_duration_ms ?? 300),
    transitionEasing: row.transition_easing ? String(row.transition_easing) : 'Ease In Out',
    transitionDistance: Number(row.transition_distance ?? 12),
    sortOrder: Number(row.sort_order || 0),
    updatedAt: String(row.updated_at || ''),
});

export function useProjectPages(projectId: string | null): UseProjectPagesResult {
    const [pages, setPages] = useState<ProjectPage[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const refreshRequestIdRef = useRef(0);

    const refreshPages = useCallback(async () => {
        const requestId = refreshRequestIdRef.current + 1;
        refreshRequestIdRef.current = requestId;

        if (!projectId) {
            if (requestId === refreshRequestIdRef.current) {
                setPages([]);
                setLoading(false);
            }
            return;
        }
        if (!isSupabaseConfigured) {
            if (requestId === refreshRequestIdRef.current) {
                setPages([]);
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
                .from('project_pages')
                .select(
                    'id, project_id, name, page_slug, code, is_dynamic_page, cms_collection_id, cms_item_slug, seo_cms_title_field, seo_cms_description_field, seo_cms_keywords_field, seo_cms_image_field, transition_type, transition_duration_ms, transition_easing, transition_distance, sort_order, updated_at'
                )
                .eq('project_id', projectId)
                .order('sort_order', { ascending: true })
                .order('updated_at', { ascending: false });
            if (fetchError) throw fetchError;

            const rows = (data || []) as Array<Record<string, unknown>>;
            if (requestId === refreshRequestIdRef.current) {
                setPages(rows.map(rowToProjectPage));
            }
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Failed to load project pages.';
            if (requestId === refreshRequestIdRef.current) {
                setError(message);
            }
        } finally {
            if (requestId === refreshRequestIdRef.current) {
                setLoading(false);
            }
        }
    }, [projectId]);

    useEffect(() => {
        refreshPages();
    }, [refreshPages]);

    const updatePageSeoBindings = useCallback(async (pageId: string, updates: UpdatePageSeoBindingsInput) => {
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');
        const id = String(pageId || '').trim();
        if (!id) return;

        const payload: Record<string, string | null> = {
            seo_cms_title_field: updates.seoCmsTitleField ?? null,
            seo_cms_description_field: updates.seoCmsDescriptionField ?? null,
            seo_cms_keywords_field: updates.seoCmsKeywordsField ?? null,
            seo_cms_image_field: updates.seoCmsImageField ?? null,
        };
        if (updates.cmsItemSlug !== undefined) {
            payload.cms_item_slug = updates.cmsItemSlug ?? null;
        }

        const { error: updateError } = await supabase
            .from('project_pages')
            .update(payload)
            .eq('id', id);
        if (updateError) throw updateError;

        setPages((prev) =>
            prev.map((page) =>
                page.id === id
                    ? {
                        ...page,
                        seoCmsTitleField: updates.seoCmsTitleField ?? null,
                        seoCmsDescriptionField: updates.seoCmsDescriptionField ?? null,
                        seoCmsKeywordsField: updates.seoCmsKeywordsField ?? null,
                        seoCmsImageField: updates.seoCmsImageField ?? null,
                        cmsItemSlug: updates.cmsItemSlug !== undefined ? (updates.cmsItemSlug ?? null) : page.cmsItemSlug,
                    }
                    : page
            )
        );
    }, []);

    const reorderPages = useCallback(async (orderedPageIds: string[]) => {
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');
        const ids = orderedPageIds
            .map((pageId) => String(pageId || '').trim())
            .filter(Boolean);
        if (ids.length === 0) return;

        const updates = ids.map((id, index) =>
            supabase
                .from('project_pages')
                .update({ sort_order: index })
                .eq('id', id)
        );
        const results = await Promise.all(updates);
        const firstError = results.find((result) => result.error)?.error;
        if (firstError) throw firstError;

        setPages((prev) => {
            const map = new Map(prev.map((page) => [page.id, page]));
            return ids
                .map((id, index) => {
                    const page = map.get(id);
                    if (!page) return null;
                    return { ...page, sortOrder: index };
                })
                .filter((page): page is ProjectPage => Boolean(page));
        });
    }, []);

    const updatePageTransition = useCallback(async (pageId: string, updates: UpdatePageTransitionInput) => {
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');
        const id = String(pageId || '').trim();
        if (!id) return;

        const payload = {
            transition_type: updates.transitionType ?? 'Instant',
            transition_duration_ms: updates.transitionDurationMs ?? 300,
            transition_easing: updates.transitionEasing ?? 'Ease In Out',
            transition_distance: updates.transitionDistance ?? 12,
        };

        const { error: updateError } = await supabase
            .from('project_pages')
            .update(payload)
            .eq('id', id);
        if (updateError) throw updateError;

        setPages((prev) =>
            prev.map((page) =>
                page.id === id
                    ? {
                        ...page,
                        transitionType: payload.transition_type,
                        transitionDurationMs: payload.transition_duration_ms,
                        transitionEasing: payload.transition_easing,
                        transitionDistance: payload.transition_distance,
                    }
                    : page
            )
        );
    }, []);

    const pagesBySlug = useMemo(() => {
        const map = new Map<string, ProjectPage>();
        for (const page of pages) {
            map.set(page.pageSlug, page);
        }
        return map;
    }, [pages]);

    const getPageBySlug = useCallback((slug: string) => {
        return pagesBySlug.get(String(slug || '').trim()) || null;
    }, [pagesBySlug]);

    return {
        pages,
        loading,
        error,
        refreshPages,
        updatePageSeoBindings,
        updatePageTransition,
        reorderPages,
        getPageBySlug,
    };
}
