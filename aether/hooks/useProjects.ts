import { useState, useEffect, useCallback, useRef } from 'react';
import { isSupabaseConfigured, supabase, ProjectRow } from '../lib/supabase';
import { insertDefaultHomePage } from '../lib/projectPagesSync';
import { Project, File, Message } from '../types';

type ProjectSiteSummaryRow = {
    project_id?: string | null;
    slug?: string | null;
    access_mode?: string | null;
    current_status?: string | null;
    current_version_number?: number | null;
    private_access_token?: string | null;
};

interface UseProjectsReturn {
    projects: Project[];
    loading: boolean;
    error: string | null;
    createProject: (project: Partial<Project>) => Promise<Project>;
    updateProject: (id: string, updates: Partial<Project>) => Promise<void>;
    deleteProject: (id: string) => Promise<void>;
    refreshProjects: () => Promise<void>;
    shareProject: (id: string) => Promise<string>;
    unshareProject: (id: string) => Promise<void>;
    pinProject: (id: string) => Promise<void>;
    unpinProject: (id: string) => Promise<void>;
}

// Convert database row to app Project type
const rowToProject = (row: ProjectRow, site?: ProjectSiteSummaryRow | null): Project => {
    const thumbnailPath = (row.thumbnail_path ?? null) ? String(row.thumbnail_path).trim() : null;
    const thumbnailUrl = (() => {
        if (!thumbnailPath) return null;
        try {
            const { data } = supabase.storage.from('aether-assets').getPublicUrl(thumbnailPath);
            return data?.publicUrl ?? null;
        } catch {
            return null;
        }
    })();

    return ({
        id: row.id,
        userId: row.user_id,
        name: row.name,
        lastModified: new Date(row.updated_at).getTime(),
        files: row.files as File[],
        previewCode: row.preview_code,
        thumbnailPath,
        thumbnailUrl,
        messages: row.messages as Message[],
        shareId: row.share_id,
        isPublic: row.is_public,
        isPinned: row.is_pinned,
        pinnedAt: row.pinned_at ? new Date(row.pinned_at).getTime() : undefined,
        siteSlug: site?.slug ? String(site.slug).trim() : null,
        siteAccessMode: site?.access_mode ? String(site.access_mode).trim().toLowerCase() as Project['siteAccessMode'] : null,
        siteDeploymentStatus: site?.current_status ? String(site.current_status).trim().toLowerCase() as Project['siteDeploymentStatus'] : null,
        siteVersionNumber: typeof site?.current_version_number === 'number' ? site.current_version_number : site?.current_version_number ? Number(site.current_version_number) : null,
        sitePrivateAccessToken: site?.private_access_token ? String(site.private_access_token).trim() : null,
    });
};

// Convert app Project to database row format
const projectToRow = (project: Partial<Project>, userId: string) => ({
    user_id: userId,
    name: project.name || 'Untitled Project',
    files: project.files || [],
    preview_code: project.previewCode || '',
    messages: project.messages || [],
});

export function useProjects(userId: string | undefined, userEmail?: string | null): UseProjectsReturn {
    const [projects, setProjects] = useState<Project[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const refreshRequestIdRef = useRef(0);

    // Fetch all projects for the user
    const refreshProjects = useCallback(async () => {
        const requestId = refreshRequestIdRef.current + 1;
        refreshRequestIdRef.current = requestId;

        if (!userId) {
            if (requestId === refreshRequestIdRef.current) {
                setProjects([]);
                setLoading(false);
            }
            return;
        }
        if (!isSupabaseConfigured) {
            if (requestId === refreshRequestIdRef.current) {
                setProjects([]);
                setLoading(false);
                setError('Supabase is not configured.');
            }
            return;
        }

        if (requestId === refreshRequestIdRef.current) {
            setLoading(true);
            setError(null);
        }

        try {
            let invitedProjectIds: string[] = [];
            const normalizedEmail = String(userEmail || '').trim().toLowerCase();
            if (normalizedEmail) {
                const { data: inviteRows, error: invitesError } = await supabase
                    .from('cms_invites')
                    .select('project_id')
                    .eq('status', 'accepted')
                    .ilike('email', normalizedEmail);
                if (invitesError) throw invitesError;
                invitedProjectIds = Array.from(new Set(
                    (inviteRows || [])
                        .map((row) => String((row as { project_id?: string }).project_id || '').trim())
                        .filter(Boolean)
                ));
            }

            let projectsQuery = supabase
                .from('projects')
                .select('*')
                .order('updated_at', { ascending: false });

            if (invitedProjectIds.length > 0) {
                const joinedIds = invitedProjectIds.join(',');
                projectsQuery = projectsQuery.or(`user_id.eq.${userId},id.in.(${joinedIds})`);
            } else {
                projectsQuery = projectsQuery.eq('user_id', userId);
            }

            const { data, error: fetchError } = await projectsQuery;

            if (fetchError) throw fetchError;

            if (requestId === refreshRequestIdRef.current) {
                const projectRows = (data || []) as ProjectRow[];
                const projectIds = projectRows.map((row) => String(row.id || '').trim()).filter(Boolean);
                let projectSiteRows: ProjectSiteSummaryRow[] = [];

                if (projectIds.length > 0) {
                    const { data: siteData, error: siteError } = await supabase
                        .from('project_sites')
                        .select('project_id,slug,access_mode,current_status,current_version_number,private_access_token')
                        .in('project_id', projectIds);

                    const siteErrorMessage = String((siteError as { message?: unknown } | null)?.message || '').toLowerCase();
                    const missingSiteTable = siteErrorMessage.includes('project_sites') && siteErrorMessage.includes('does not exist');
                    if (siteError && !missingSiteTable) throw siteError;
                    projectSiteRows = missingSiteTable ? [] : (siteData || []) as ProjectSiteSummaryRow[];
                }

                const siteByProjectId = new Map(
                    projectSiteRows
                        .map((row) => [String(row.project_id || '').trim(), row] as const)
                        .filter(([projectId]) => Boolean(projectId))
                );

                setProjects(projectRows.map((row) => rowToProject(row, siteByProjectId.get(String(row.id || '').trim()) || null)));
            }
        } catch (err: unknown) {
            console.error('Error fetching projects:', err);
            const message = err instanceof Error ? err.message : 'Failed to load projects.';
            if (requestId === refreshRequestIdRef.current) {
                setError(message);
            }
        } finally {
            if (requestId === refreshRequestIdRef.current) {
                setLoading(false);
            }
        }
    }, [userEmail, userId]);

    // Initial load
    useEffect(() => {
        refreshProjects();
    }, [refreshProjects]);

    // Create a new project
    const createProject = useCallback(async (project: Partial<Project>): Promise<Project> => {
        if (!userId) throw new Error('Must be logged in to create projects');
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');

        const { data, error: insertError } = await supabase
            .from('projects')
            .insert(projectToRow(project, userId))
            .select()
            .single();

        if (insertError) throw insertError;

        const newProject = rowToProject(data);
        setProjects(prev => [newProject, ...prev]);
        insertDefaultHomePage(newProject.id);
        return newProject;
    }, [userId]);

    // Update an existing project
    const updateProject = useCallback(async (id: string, updates: Partial<Project>) => {
        if (!userId) throw new Error('Must be logged in to update projects');
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');

        const updateData: Record<string, unknown> = {};
        if (updates.name !== undefined) updateData.name = updates.name;
        if (updates.files !== undefined) updateData.files = updates.files;
        if (updates.previewCode !== undefined) updateData.preview_code = updates.previewCode;
        if (updates.messages !== undefined) updateData.messages = updates.messages;
        if (updates.thumbnailPath !== undefined) updateData.thumbnail_path = updates.thumbnailPath;

        const { error: updateError } = await supabase
            .from('projects')
            .update(updateData)
            .eq('id', id)
            .eq('user_id', userId);

        if (updateError) throw updateError;

        const resolvedThumbnailUrl = (() => {
            if (updates.thumbnailUrl !== undefined) return updates.thumbnailUrl;
            if (updates.thumbnailPath === undefined) return undefined;
            if (!updates.thumbnailPath) return null;
            try {
                const { data } = supabase.storage.from('aether-assets').getPublicUrl(updates.thumbnailPath);
                return data?.publicUrl ?? null;
            } catch {
                return null;
            }
        })();

        setProjects(prev =>
            prev.map(p =>
                p.id === id
                    ? {
                        ...p,
                        ...updates,
                        ...(resolvedThumbnailUrl !== undefined ? { thumbnailUrl: resolvedThumbnailUrl } : {}),
                        lastModified: Date.now(),
                    }
                    : p
            )
        );
    }, [userId]);

    // Delete a project
    const deleteProject = useCallback(async (id: string) => {
        if (!userId) throw new Error('Must be logged in to delete projects');
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');

        const { error: deleteError } = await supabase
            .from('projects')
            .delete()
            .eq('id', id)
            .eq('user_id', userId);

        if (deleteError) throw deleteError;

        setProjects(prev => prev.filter(p => p.id !== id));
    }, [userId]);

    // Share a project (generate share_id and set is_public = true)
    const shareProject = useCallback(async (id: string): Promise<string> => {
        if (!userId) throw new Error('Must be logged in to share projects');
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');

        // Generate a short unique share ID
        const shareId = crypto.randomUUID().split('-')[0];

        const { error: updateError } = await supabase
            .from('projects')
            .update({ share_id: shareId, is_public: true })
            .eq('id', id)
            .eq('user_id', userId);

        if (updateError) throw updateError;

        setProjects(prev =>
            prev.map(p =>
                p.id === id
                    ? { ...p, shareId, isPublic: true }
                    : p
            )
        );

        return shareId;
    }, [userId]);

    // Unshare a project (set is_public = false)
    const unshareProject = useCallback(async (id: string): Promise<void> => {
        if (!userId) throw new Error('Must be logged in to unshare projects');
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');

        const { error: updateError } = await supabase
            .from('projects')
            .update({ is_public: false })
            .eq('id', id)
            .eq('user_id', userId);

        if (updateError) throw updateError;

        setProjects(prev =>
            prev.map(p =>
                p.id === id
                    ? { ...p, isPublic: false }
                    : p
            )
        );
    }, [userId]);

    // Pin a project (set is_pinned = true, pinned_at = now)
    const pinProject = useCallback(async (id: string): Promise<void> => {
        if (!userId) throw new Error('Must be logged in to pin projects');
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');

        const now = new Date().toISOString();

        const { error: updateError } = await supabase
            .from('projects')
            .update({ is_pinned: true, pinned_at: now })
            .eq('id', id)
            .eq('user_id', userId);

        if (updateError) throw updateError;

        setProjects(prev =>
            prev.map(p =>
                p.id === id
                    ? { ...p, isPinned: true, pinnedAt: new Date(now).getTime() }
                    : p
            )
        );
    }, [userId]);

    // Unpin a project (set is_pinned = false, pinned_at = null)
    const unpinProject = useCallback(async (id: string): Promise<void> => {
        if (!userId) throw new Error('Must be logged in to unpin projects');
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');

        const { error: updateError } = await supabase
            .from('projects')
            .update({ is_pinned: false, pinned_at: null })
            .eq('id', id)
            .eq('user_id', userId);

        if (updateError) throw updateError;

        setProjects(prev =>
            prev.map(p =>
                p.id === id
                    ? { ...p, isPinned: false, pinnedAt: undefined }
                    : p
            )
        );
    }, [userId]);

    return {
        projects,
        loading,
        error,
        createProject,
        updateProject,
        deleteProject,
        refreshProjects,
        shareProject,
        unshareProject,
        pinProject,
        unpinProject,
    };
}
