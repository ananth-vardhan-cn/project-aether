import { File } from '../types';
import { isSupabaseConfigured, supabase } from './supabase';

export const FREE_PROJECT_PAGE_LIMIT = 2;
export const PROJECT_PAGE_LIMIT = 100;
const PRO_TIERS = new Set(['pro', 'max', 'ultra', 'elite']);

function asLowerString(value: unknown) {
    return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function resolveProjectPageLimit(subscriptionTier?: unknown, subscriptionStatus?: unknown) {
    const tier = asLowerString(subscriptionTier);
    const status = asLowerString(subscriptionStatus);
    const isPaidActive = status === 'active' && PRO_TIERS.has(tier);
    return isPaidActive ? PROJECT_PAGE_LIMIT : FREE_PROJECT_PAGE_LIMIT;
}

function normalizeSlug(input: string) {
    return input
        .toLowerCase()
        .trim()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9/_:-]/g, '')
        .replace(/-+/g, '-')
        .replace(/^[-/]+|[-/]+$/g, '') || 'home';
}

function labelFromSlug(slug: string) {
    if (slug === 'home') return 'Home';
    return slug
        .split(/[-_/]+/)
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ');
}

export function fileNameToPageSlug(fileName: string) {
    const raw = String(fileName || '').trim().toLowerCase();
    if (!raw) return 'home';
    if (raw === 'index.html' || raw === 'index.htm') return 'home';
    const noExt = raw.replace(/\.(html|htm)$/i, '');
    return normalizeSlug(noExt || 'home');
}

export function pageSlugToFileName(slug: string) {
    const normalized = normalizeSlug(slug);
    return normalized === 'home' ? 'index.html' : `${normalized}.html`;
}

export async function insertDefaultHomePage(projectId: string) {
    if (!isSupabaseConfigured || !projectId) return;
    try {
        await supabase
            .from('project_pages')
            .upsert(
                [{
                    project_id: projectId,
                    name: 'Home',
                    page_slug: 'home',
                    code: '',
                    sort_order: 0,
                    is_dynamic_page: false,
                }],
                { onConflict: 'project_id,page_slug' }
            );
    } catch {
        // best effort during rollout
    }
}

export async function upsertProjectPagesFromFiles(projectId: string, files: File[]) {
    if (!isSupabaseConfigured || !projectId) return;

    const htmlFiles = (files || []).filter((file) => {
        const name = String(file?.name || '').toLowerCase();
        return name.endsWith('.html') || name.endsWith('.htm');
    });
    if (htmlFiles.length === 0) return;

    const deduped = new Map<string, File>();
    for (const file of htmlFiles) {
        const slug = fileNameToPageSlug(file.name);
        if (!deduped.has(slug)) deduped.set(slug, file);
    }

    const rows = Array.from(deduped.entries()).map(([slug, file], index) => ({
        project_id: projectId,
        name: labelFromSlug(slug),
        page_slug: slug,
        code: String(file.content || ''),
        sort_order: index,
    }));

    try {
        await supabase.from('project_pages').upsert(rows, { onConflict: 'project_id,page_slug' });
    } catch {
        // best effort during rollout
    }
}

type UpsertDynamicProjectPageInput = {
    pageSlug: string;
    name?: string;
    code?: string;
    collectionId: string;
    sortOrder?: number;
};

export async function upsertDynamicProjectPage(projectId: string, input: UpsertDynamicProjectPageInput) {
    if (!isSupabaseConfigured || !projectId || !input?.collectionId) return;

    const pageSlug = normalizeSlug(input.pageSlug || 'dynamic-page');
    const name = String(input.name || labelFromSlug(pageSlug) || 'Dynamic Page');

    try {
        await supabase.from('project_pages').upsert(
            [{
                project_id: projectId,
                page_slug: pageSlug,
                name,
                code: String(input.code || ''),
                sort_order: Number.isFinite(input.sortOrder) ? input.sortOrder : 0,
                is_dynamic_page: true,
                cms_collection_id: input.collectionId,
                seo_cms_title_field: 'title',
                seo_cms_description_field: 'text',
                seo_cms_keywords_field: 'slug',
                seo_cms_image_field: 'image',
            }],
            { onConflict: 'project_id,page_slug' }
        );
    } catch {
        // best effort during rollout
    }
}

export async function deleteProjectPageBySlug(projectId: string, pageSlug: string) {
    if (!isSupabaseConfigured || !projectId || !pageSlug) return;
    try {
        await supabase
            .from('project_pages')
            .delete()
            .eq('project_id', projectId)
            .eq('page_slug', normalizeSlug(pageSlug));
    } catch {
        // best effort during rollout
    }
}
