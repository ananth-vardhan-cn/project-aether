import { useCallback } from 'react';
import type { CmsInviteRole } from './useCmsInvites';

type UseCmsInviteActionsArgs = {
  inviteEmail: string;
  inviteRole: CmsInviteRole;
  currentProjectId: string | null;
  cmsAdminLink: string;
  ensureCmsOwnerAccess: () => boolean;
  createCmsInvite: (email: string, role: CmsInviteRole, invitedBy?: string | null) => Promise<unknown>;
  revokeCmsInvite: (inviteId: string) => Promise<void>;
  deleteCmsInvite: (inviteId: string) => Promise<void>;
  userId: string | null;
  setHeaderMenuError: (value: string | null) => void;
  setIsSendingInvite: (value: boolean) => void;
  setInviteEmail: (value: string) => void;
  setCopiedCmsAdminLink: (value: boolean) => void;
  setCopiedInviteId: (value: string | null | ((prev: string | null) => string | null)) => void;
};

export function useCmsInviteActions({
  inviteEmail,
  inviteRole,
  currentProjectId,
  cmsAdminLink,
  ensureCmsOwnerAccess,
  createCmsInvite,
  revokeCmsInvite,
  deleteCmsInvite,
  userId,
  setHeaderMenuError,
  setIsSendingInvite,
  setInviteEmail,
  setCopiedCmsAdminLink,
  setCopiedInviteId,
}: UseCmsInviteActionsArgs) {
  const handleCreateInvite = useCallback(async () => {
    if (!ensureCmsOwnerAccess()) return;
    const email = String(inviteEmail || '').trim();
    if (!email) {
      setHeaderMenuError('Enter an email for invite.');
      return;
    }
    setIsSendingInvite(true);
    try {
      await createCmsInvite(email, inviteRole, userId);
      setInviteEmail('');
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to create invite.';
      setHeaderMenuError(message);
    } finally {
      setIsSendingInvite(false);
    }
  }, [
    createCmsInvite,
    ensureCmsOwnerAccess,
    inviteEmail,
    inviteRole,
    setHeaderMenuError,
    setInviteEmail,
    setIsSendingInvite,
    userId,
  ]);

  const handleRevokeInvite = useCallback(async (inviteId: string) => {
    if (!ensureCmsOwnerAccess()) return;
    const id = String(inviteId || '').trim();
    if (!id) return;
    try {
      await revokeCmsInvite(id);
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to revoke invite.';
      setHeaderMenuError(message);
    }
  }, [ensureCmsOwnerAccess, revokeCmsInvite, setHeaderMenuError]);

  const handleDeleteInvite = useCallback(async (inviteId: string) => {
    if (!ensureCmsOwnerAccess()) return;
    const id = String(inviteId || '').trim();
    if (!id) return;
    if (!window.confirm('Delete this invite?')) return;
    try {
      await deleteCmsInvite(id);
      setHeaderMenuError(null);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to delete invite.';
      setHeaderMenuError(message);
    }
  }, [deleteCmsInvite, ensureCmsOwnerAccess, setHeaderMenuError]);

  const handleCopyCmsAdminLink = useCallback(async () => {
    if (!cmsAdminLink) return;
    try {
      await navigator.clipboard.writeText(cmsAdminLink);
      setCopiedCmsAdminLink(true);
      setHeaderMenuError(null);
      window.setTimeout(() => setCopiedCmsAdminLink(false), 1500);
    } catch {
      setHeaderMenuError('Failed to copy CMS admin link.');
    }
  }, [cmsAdminLink, setCopiedCmsAdminLink, setHeaderMenuError]);

  const handleCopyInviteLink = useCallback(async (inviteId: string, inviteToken: string | null) => {
    if (!ensureCmsOwnerAccess()) return;
    if (!inviteToken || !currentProjectId || typeof window === 'undefined') {
      setHeaderMenuError('Invite link is not available yet.');
      return;
    }
    const link = `${window.location.origin}/studio?project=${currentProjectId}&cms=1&cmsInvite=${encodeURIComponent(inviteToken)}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiedInviteId(inviteId);
      setHeaderMenuError(null);
      window.setTimeout(() => setCopiedInviteId((prev) => (prev === inviteId ? null : prev)), 1500);
    } catch {
      setHeaderMenuError('Failed to copy invite link.');
    }
  }, [currentProjectId, ensureCmsOwnerAccess, setCopiedInviteId, setHeaderMenuError]);

  return {
    handleCopyCmsAdminLink,
    handleCopyInviteLink,
    handleCreateInvite,
    handleDeleteInvite,
    handleRevokeInvite,
  };
}
