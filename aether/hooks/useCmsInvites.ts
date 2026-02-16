import { useCallback, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';

export type CmsInviteRole = 'editor' | 'viewer';
export type CmsInviteStatus = 'pending' | 'accepted' | 'revoked';

export type CmsInvite = {
    id: string;
    projectId: string;
    email: string;
    role: CmsInviteRole;
    status: CmsInviteStatus;
    inviteToken: string | null;
    invitedBy: string | null;
    acceptedBy: string | null;
    acceptedAt: string | null;
    createdAt: string;
    updatedAt: string;
};

type UseCmsInvitesResult = {
    invites: CmsInvite[];
    loading: boolean;
    error: string | null;
    refreshInvites: () => Promise<void>;
    createInvite: (email: string, role: CmsInviteRole, invitedBy?: string | null) => Promise<CmsInvite>;
    revokeInvite: (inviteId: string) => Promise<void>;
    deleteInvite: (inviteId: string) => Promise<void>;
};

const rowToInvite = (row: Record<string, unknown>): CmsInvite => ({
    id: String(row.id || ''),
    projectId: String(row.project_id || ''),
    email: String(row.email || ''),
    role: String(row.role || 'editor') as CmsInviteRole,
    status: String(row.status || 'pending') as CmsInviteStatus,
    inviteToken: row.invite_token ? String(row.invite_token) : null,
    invitedBy: row.invited_by ? String(row.invited_by) : null,
    acceptedBy: row.accepted_by ? String(row.accepted_by) : null,
    acceptedAt: row.accepted_at ? String(row.accepted_at) : null,
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
});

export function useCmsInvites(projectId: string | null, enabled = true): UseCmsInvitesResult {
    const [invites, setInvites] = useState<CmsInvite[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const refreshRequestIdRef = useRef(0);

    const refreshInvites = useCallback(async () => {
        if (!enabled) return;

        const requestId = refreshRequestIdRef.current + 1;
        refreshRequestIdRef.current = requestId;

        if (!projectId) {
            if (requestId === refreshRequestIdRef.current) {
                setInvites([]);
                setLoading(false);
            }
            return;
        }
        if (!isSupabaseConfigured) {
            if (requestId === refreshRequestIdRef.current) {
                setInvites([]);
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
                .from('cms_invites')
                .select('id, project_id, email, role, status, invite_token, invited_by, accepted_by, accepted_at, created_at, updated_at')
                .eq('project_id', projectId)
                .order('created_at', { ascending: false });
            if (fetchError) throw fetchError;

            const rows = (data || []) as Array<Record<string, unknown>>;
            if (requestId === refreshRequestIdRef.current) {
                setInvites(rows.map(rowToInvite));
            }
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Failed to load CMS invites.';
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
        refreshInvites();
    }, [refreshInvites]);

    const createInvite = useCallback(async (email: string, role: CmsInviteRole, invitedBy?: string | null) => {
        if (!projectId) throw new Error('Select a project first.');
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');

        const normalizedEmail = String(email || '').trim().toLowerCase();
        if (!normalizedEmail || !normalizedEmail.includes('@')) {
            throw new Error('Enter a valid email address.');
        }

        const { data, error: insertError } = await supabase
            .from('cms_invites')
            .insert({
                project_id: projectId,
                email: normalizedEmail,
                role,
                invited_by: invitedBy || null,
                status: 'pending',
            })
            .select('id, project_id, email, role, status, invite_token, invited_by, accepted_by, accepted_at, created_at, updated_at')
            .single();
        if (insertError) throw insertError;

        const created = rowToInvite((data || {}) as Record<string, unknown>);
        setInvites((prev) => [created, ...prev.filter((invite) => invite.id !== created.id)]);
        return created;
    }, [projectId]);

    const revokeInvite = useCallback(async (inviteId: string) => {
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');
        const id = String(inviteId || '').trim();
        if (!id) return;

        const { error: updateError } = await supabase
            .from('cms_invites')
            .update({ status: 'revoked' })
            .eq('id', id);
        if (updateError) throw updateError;

        setInvites((prev) => prev.map((invite) => (invite.id === id ? { ...invite, status: 'revoked' } : invite)));
    }, []);

    const deleteInvite = useCallback(async (inviteId: string) => {
        if (!isSupabaseConfigured) throw new Error('Supabase is not configured.');
        const id = String(inviteId || '').trim();
        if (!id) return;

        const { error: deleteError } = await supabase
            .from('cms_invites')
            .delete()
            .eq('id', id);
        if (deleteError) throw deleteError;

        setInvites((prev) => prev.filter((invite) => invite.id !== id));
    }, []);

    return {
        invites,
        loading,
        error,
        refreshInvites,
        createInvite,
        revokeInvite,
        deleteInvite,
    };
}
