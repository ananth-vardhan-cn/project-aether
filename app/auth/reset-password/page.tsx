'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/aether/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default function ResetPasswordPage() {
    const { loading, user, passwordRecovery, signOut, updatePassword } = useAuth();
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [success, setSuccess] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [hasResolvedInitialState, setHasResolvedInitialState] = useState(false);

    useEffect(() => {
        if (!loading) {
            setHasResolvedInitialState(true);
        }
    }, [loading]);

    const canResetPassword = Boolean(user) && passwordRecovery.active;
    const showInitialLoader = loading && !hasResolvedInitialState;
    const helperMessage = useMemo(() => {
        if (success) {
            return 'Your password has been updated. You can head back to the studio now.';
        }
        if (passwordRecovery.error) {
            return passwordRecovery.error;
        }
        if (!loading && !canResetPassword) {
            return 'This password reset link is missing, expired, or has already been used. Request a fresh one from sign in and use the latest email.';
        }
        return 'Choose a new password for your account.';
    }, [canResetPassword, loading, passwordRecovery.error, success]);

    const handleSubmit = async (event: React.FormEvent) => {
        event.preventDefault();
        if (!canResetPassword || submitting) return;

        const normalizedPassword = String(password || '');
        if (normalizedPassword.length < 6) {
            setError('Password must be at least 6 characters.');
            return;
        }
        if (normalizedPassword !== confirmPassword) {
            setError('Passwords do not match.');
            return;
        }

        setSubmitting(true);
        setError(null);
        try {
            await updatePassword(normalizedPassword);
            await signOut();
            setSuccess(true);
            setPassword('');
            setConfirmPassword('');
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Unable to update password.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <main className="mx-auto flex min-h-[calc(100vh-9rem)] w-full max-w-6xl items-center justify-center px-4 py-12 sm:px-6">
            <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#101216]/90 p-6 text-foreground shadow-[0_24px_80px_rgba(0,0,0,0.35)] backdrop-blur-xl sm:p-7">
                <div className="mb-6 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                        Account Recovery
                    </p>
                    <h1 className="text-2xl font-semibold text-white">
                        {success ? 'Password updated' : 'Reset your password'}
                    </h1>
                    <p className="text-sm leading-6 text-white/72">{helperMessage}</p>
                </div>

                {showInitialLoader ? (
                    <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-white/72">
                        <div className="h-4 w-4 animate-spin rounded-full border-2 border-white/25 border-t-white/85" />
                        Preparing your reset session...
                    </div>
                ) : success ? (
                    <div className="grid gap-3">
                        <Button asChild className="w-full">
                            <Link href="/studio?auth=signin">Back to sign in</Link>
                        </Button>
                    </div>
                ) : canResetPassword ? (
                    <form onSubmit={handleSubmit} className="grid gap-4">
                        <div className="grid gap-2">
                            <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                                New password
                            </Label>
                            <Input
                                type="password"
                                value={password}
                                onChange={(event) => setPassword(event.target.value)}
                                minLength={6}
                                required
                                placeholder="Enter a new password"
                                className="h-11 rounded-xl border-white/10 bg-black/25 text-sm"
                            />
                        </div>

                        <div className="grid gap-2">
                            <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                                Confirm password
                            </Label>
                            <Input
                                type="password"
                                value={confirmPassword}
                                onChange={(event) => setConfirmPassword(event.target.value)}
                                minLength={6}
                                required
                                placeholder="Repeat your new password"
                                className="h-11 rounded-xl border-white/10 bg-black/25 text-sm"
                            />
                        </div>

                        {error ? (
                            <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                                {error}
                            </div>
                        ) : null}

                        <Button type="submit" disabled={submitting} className="h-11 w-full rounded-xl">
                            {submitting ? 'Updating password...' : 'Update password'}
                        </Button>
                    </form>
                ) : (
                    <div className="grid gap-3">
                        <Button asChild className="w-full">
                            <Link href="/studio">Back to sign in</Link>
                        </Button>
                    </div>
                )}
            </div>
        </main>
    );
}
