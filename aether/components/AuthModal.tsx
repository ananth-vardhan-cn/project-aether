import React, { useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';

import { Icons } from './ui/Icons';

interface AuthModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSignIn: (email: string, password: string) => Promise<void>;
    onSignUp: (email: string, password: string) => Promise<{ requiresEmailVerification: boolean }>;
    onGoogleSignIn: () => Promise<void>;
    onResendConfirmationEmail?: (email: string) => Promise<void>;
    onRequestPasswordReset?: (email: string) => Promise<void>;
    authRedirectFeedback?: {
        title: string;
        message: string;
        email: string | null;
    } | null;
    onClearAuthRedirectFeedback?: () => void;
    context?: 'site' | 'studio';
}

const RESEND_COOLDOWN_SECONDS = 60;
const TIMER_CIRCUMFERENCE = 62.83;

export const AuthModal: React.FC<AuthModalProps> = ({
    isOpen,
    onClose,
    onSignIn,
    onSignUp,
    onGoogleSignIn,
    onResendConfirmationEmail,
    onRequestPasswordReset,
    authRedirectFeedback,
    onClearAuthRedirectFeedback,
    context = 'studio',
}) => {
    const [isSignUp, setIsSignUp] = useState(false);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [resendingVerification, setResendingVerification] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);
    const [resendCooldownRemaining, setResendCooldownRemaining] = useState(0);
    const [showVerificationStep, setShowVerificationStep] = useState(false);
    const [showPasswordResetStep, setShowPasswordResetStep] = useState(false);
    const [verificationStepTitle, setVerificationStepTitle] = useState('Confirm Your Email');
    const [verificationStepMessage, setVerificationStepMessage] = useState(
        'Click the verification link we sent to:'
    );
    const [passwordResetEmail, setPasswordResetEmail] = useState('');
    const [passwordResetSentTo, setPasswordResetSentTo] = useState<string | null>(null);
    const [sendingPasswordReset, setSendingPasswordReset] = useState(false);

    useEffect(() => {
        if (resendCooldownRemaining <= 0) return;
        const timer = window.setInterval(() => {
            setResendCooldownRemaining((current) => (current > 0 ? current - 1 : 0));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [resendCooldownRemaining]);

    const resendCooldownProgress = useMemo(() => {
        if (resendCooldownRemaining <= 0) return 1;
        return Math.max(
            0,
            Math.min(1, (RESEND_COOLDOWN_SECONDS - resendCooldownRemaining) / RESEND_COOLDOWN_SECONDS)
        );
    }, [resendCooldownRemaining]);

    const resendCooldownLabel = useMemo(() => {
        if (resendCooldownRemaining <= 0) return '';
        const minutes = Math.floor(resendCooldownRemaining / 60);
        const seconds = resendCooldownRemaining % 60;
        if (minutes <= 0) return `${seconds}s`;
        return `${minutes}:${String(seconds).padStart(2, '0')}`;
    }, [resendCooldownRemaining]);

    useEffect(() => {
        if (!isOpen || !authRedirectFeedback) return;
        setShowVerificationStep(true);
        setShowPasswordResetStep(false);
        setIsSignUp(false);
        setVerificationStepTitle(authRedirectFeedback.title);
        setVerificationStepMessage(authRedirectFeedback.message);
        setPendingVerificationEmail(authRedirectFeedback.email);
        setPassword('');
        setError(null);
    }, [authRedirectFeedback, isOpen]);

    const startResendCooldown = () => {
        setResendCooldownRemaining(RESEND_COOLDOWN_SECONDS);
    };

    const resetVerificationStepCopy = () => {
        setVerificationStepTitle('Confirm Your Email');
        setVerificationStepMessage('Click the verification link we sent to:');
    };

    const resetPasswordResetStep = () => {
        setShowPasswordResetStep(false);
        setPasswordResetEmail('');
        setPasswordResetSentTo(null);
        setSendingPasswordReset(false);
    };

    const resetTransientState = () => {
        setError(null);
        setPendingVerificationEmail(null);
        setResendCooldownRemaining(0);
        setShowVerificationStep(false);
        resetPasswordResetStep();
        setResendingVerification(false);
        resetVerificationStepCopy();
        onClearAuthRedirectFeedback?.();
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setLoading(true);

        try {
            if (isSignUp) {
                const normalizedEmail = email.trim().toLowerCase();
                const result = await onSignUp(normalizedEmail, password);
                if (result.requiresEmailVerification) {
                    setPendingVerificationEmail(normalizedEmail);
                    startResendCooldown();
                    setPassword('');
                    resetVerificationStepCopy();
                    setShowVerificationStep(true);
                    return;
                }
            } else {
                await onSignIn(email, password);
            }

            resetTransientState();
            onClose();
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'An error occurred';
            setError(message);
        } finally {
            setLoading(false);
        }
    };

    const handleGoogleSignIn = async () => {
        setError(null);
        setLoading(true);
        try {
            await onGoogleSignIn();
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'An error occurred';
            setError(message);
            setLoading(false);
        }
    };

    const handleResendConfirmation = async () => {
        if (!pendingVerificationEmail || !onResendConfirmationEmail) return;
        if (resendCooldownRemaining > 0) return;

        setError(null);
        setResendingVerification(true);
        try {
            await onResendConfirmationEmail(pendingVerificationEmail);
            startResendCooldown();
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Unable to resend verification email.';
            if (
                message.toLowerCase().includes('security purposes') ||
                message.toLowerCase().includes('only request this after')
            ) {
                startResendCooldown();
            } else {
                setError(message);
            }
        } finally {
            setResendingVerification(false);
        }
    };

    const handleClose = () => {
        resetTransientState();
        onClose();
    };

    const handlePasswordResetRequest = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!onRequestPasswordReset) return;

        const normalizedEmail = passwordResetEmail.trim().toLowerCase();
        if (!normalizedEmail) {
            setError('Email is required.');
            return;
        }

        setError(null);
        setSendingPasswordReset(true);
        try {
            await onRequestPasswordReset(normalizedEmail);
            setPasswordResetEmail(normalizedEmail);
            setPasswordResetSentTo(normalizedEmail);
        } catch (err: unknown) {
            const message = err instanceof Error ? err.message : 'Unable to send reset email.';
            setError(message);
        } finally {
            setSendingPasswordReset(false);
        }
    };

    return (
        <Dialog
            open={isOpen}
            onOpenChange={(open) => {
                if (!open) handleClose();
            }}
        >
            <DialogContent
                className={`${context === 'site' ? 'auth-modal ' : ''}sm:max-w-md`}
                showCloseButton={false}
            >
                <DialogHeader className="auth-modal__header gap-1">
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            <DialogTitle className="auth-modal__title">
                                {showVerificationStep
                                    ? verificationStepTitle
                                    : isSignUp
                                        ? 'Create Account'
                                        : 'Welcome Back'}
                            </DialogTitle>
                            {showVerificationStep ? null : (
                                <DialogDescription className="auth-modal__description">
                                    {isSignUp
                                        ? 'Sign up to save your projects to the cloud'
                                        : 'Sign in to access your projects'}
                                </DialogDescription>
                            )}
                        </div>
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={handleClose}
                            className="auth-modal__close"
                        >
                            <Icons.X size={18} />
                            <span className="sr-only">Close</span>
                        </Button>
                    </div>
                </DialogHeader>

                {showVerificationStep ? (
                    <div className="auth-modal__body grid gap-4">
                        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                            <p className="text-sm text-white/92">{verificationStepMessage}</p>
                            {pendingVerificationEmail ? (
                                <p className="mt-2 break-all text-sm font-medium text-white">
                                    {pendingVerificationEmail}
                                </p>
                            ) : null}
                        </div>

                        {error ? (
                            <div className="auth-modal__error border-destructive/30 bg-destructive/10 text-destructive rounded-md border px-3 py-2 text-sm">
                                {error}
                            </div>
                        ) : null}

                        {pendingVerificationEmail && onResendConfirmationEmail ? (
                            <div className="flex items-center gap-3">
                                <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    disabled={resendingVerification || resendCooldownRemaining > 0}
                                    onClick={handleResendConfirmation}
                                    className="min-w-[110px] bg-white/10 text-white hover:bg-white/15 disabled:bg-white/6 disabled:text-white/55"
                                >
                                    {resendingVerification ? 'Sending...' : 'Resend email'}
                                </Button>
                                {resendCooldownRemaining > 0 ? (
                                    <div className="flex items-center gap-2 text-xs">
                                        <div
                                            aria-hidden="true"
                                            className="relative flex h-7 w-7 items-center justify-center"
                                        >
                                            <svg
                                                viewBox="0 0 28 28"
                                                className="h-7 w-7 -rotate-90"
                                            >
                                                <circle
                                                    cx="14"
                                                    cy="14"
                                                    r="10"
                                                    fill="none"
                                                    stroke="rgba(255,255,255,0.1)"
                                                    strokeWidth="2.25"
                                                />
                                                <circle
                                                    cx="14"
                                                    cy="14"
                                                    r="10"
                                                    fill="none"
                                                    stroke="rgba(255,255,255,0.94)"
                                                    strokeWidth="2.25"
                                                    strokeLinecap="round"
                                                    strokeDasharray={TIMER_CIRCUMFERENCE}
                                                    strokeDashoffset={
                                                        TIMER_CIRCUMFERENCE * (1 - resendCooldownProgress)
                                                    }
                                                    className="drop-shadow-[0_0_6px_rgba(255,255,255,0.15)] transition-[stroke-dashoffset] duration-1000 ease-linear"
                                                />
                                            </svg>
                                            <div className="absolute inset-[5px] rounded-full border border-white/10 bg-white/[0.04] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]" />
                                        </div>
                                        <span className="min-w-[2rem] font-medium tracking-[0.02em] text-white/64">
                                            {resendCooldownLabel}
                                        </span>
                                    </div>
                                ) : null}
                            </div>
                        ) : null}

                        <div className="flex flex-col gap-2">
                            <Button
                                type="button"
                                className="auth-modal__submit w-full"
                                onClick={() => {
                                    setShowVerificationStep(false);
                                    setIsSignUp(false);
                                    setError(null);
                                    resetVerificationStepCopy();
                                    onClearAuthRedirectFeedback?.();
                                }}
                            >
                                Back to sign in
                            </Button>
                            <Button
                                type="button"
                                variant="ghost"
                                className="w-full text-white/70 hover:text-white"
                                onClick={handleClose}
                            >
                                Close
                            </Button>
                        </div>
                    </div>
                ) : showPasswordResetStep ? (
                    <div className="auth-modal__body grid gap-4">
                        <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                            <p className="text-sm text-white/92">
                                Enter the email address tied to your password login and we&apos;ll send a reset link.
                            </p>
                        </div>

                        <form onSubmit={handlePasswordResetRequest} className="grid gap-4">
                            <div className="grid gap-2">
                                <Label className="auth-modal__label">Email</Label>
                                <Input
                                    type="email"
                                    value={passwordResetEmail}
                                    onChange={(e) => setPasswordResetEmail(e.target.value)}
                                    required
                                    placeholder="you@example.com"
                                    className="auth-modal__input"
                                />
                            </div>

                            {passwordResetSentTo ? (
                                <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
                                    <p className="text-sm text-white/92">
                                        If an account exists for that email, we&apos;ve sent a password reset link to:
                                    </p>
                                    <p className="mt-2 break-all text-sm font-medium text-white">
                                        {passwordResetSentTo}
                                    </p>
                                </div>
                            ) : null}

                            {error ? (
                                <div className="auth-modal__error border-destructive/30 bg-destructive/10 text-destructive rounded-md border px-3 py-2 text-sm">
                                    {error}
                                </div>
                            ) : null}

                            <div className="grid gap-2">
                                <Button
                                    type="submit"
                                    disabled={sendingPasswordReset}
                                    className="auth-modal__submit w-full"
                                >
                                    {sendingPasswordReset
                                        ? 'Sending...'
                                        : passwordResetSentTo
                                            ? 'Send another reset link'
                                            : 'Send reset link'}
                                </Button>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    className="w-full text-white/70 hover:text-white"
                                    onClick={() => {
                                        resetPasswordResetStep();
                                        setError(null);
                                        setIsSignUp(false);
                                    }}
                                >
                                    Back to sign in
                                </Button>
                            </div>
                        </form>
                    </div>
                ) : (
                    <div className="auth-modal__body grid gap-4">
                        <Button
                            type="button"
                            variant="outline"
                            disabled={loading}
                            onClick={handleGoogleSignIn}
                            className="auth-modal__google w-full justify-center gap-3"
                        >
                            <svg className="h-5 w-5" viewBox="0 0 24 24">
                                <path
                                    fill="currentColor"
                                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                                />
                                <path
                                    fill="currentColor"
                                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                                />
                                <path
                                    fill="currentColor"
                                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                                />
                                <path
                                    fill="currentColor"
                                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                                />
                            </svg>
                            Continue with Google
                        </Button>

                        <div className="relative py-1">
                            <Separator />
                            <span className="auth-modal__divider text-muted-foreground bg-background absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 px-3 text-xs">
                                or
                            </span>
                        </div>

                        <form onSubmit={handleSubmit} className="auth-modal__form grid gap-4">
                            <div className="grid gap-2">
                                <Label className="auth-modal__label">Email</Label>
                                <Input
                                    type="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    required
                                    placeholder="you@example.com"
                                    className="auth-modal__input"
                                />
                            </div>

                            <div className="grid gap-2">
                                <Label className="auth-modal__label">Password</Label>
                                <Input
                                    type="password"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    required
                                    minLength={6}
                                    placeholder="Enter your password"
                                    className="auth-modal__input"
                                />
                                {!isSignUp && onRequestPasswordReset ? (
                                    <div className="flex justify-end">
                                        <Button
                                            type="button"
                                            variant="link"
                                            className="h-auto px-0 text-xs text-white/65 hover:text-white"
                                            onClick={() => {
                                                setShowPasswordResetStep(true);
                                                setPasswordResetEmail(email.trim().toLowerCase());
                                                setPasswordResetSentTo(null);
                                                setError(null);
                                            }}
                                        >
                                            Forgot password?
                                        </Button>
                                    </div>
                                ) : null}
                            </div>

                            {error ? (
                                <div className="auth-modal__error border-destructive/30 bg-destructive/10 text-destructive rounded-md border px-3 py-2 text-sm">
                                    {error}
                                </div>
                            ) : null}

                            <Button type="submit" disabled={loading} className="auth-modal__submit w-full">
                                {loading ? 'Loading...' : isSignUp ? 'Create Account' : 'Sign In'}
                            </Button>
                        </form>

                        <p className="auth-modal__switch text-muted-foreground text-center text-sm">
                            {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
                            <Button
                                type="button"
                                variant="link"
                                className="auth-modal__switch-link h-auto px-1"
                                onClick={() => {
                                    setIsSignUp(!isSignUp);
                                    setError(null);
                                    setResendCooldownRemaining(0);
                                    resetPasswordResetStep();
                                }}
                            >
                                {isSignUp ? 'Sign In' : 'Sign Up'}
                            </Button>
                        </p>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
};
