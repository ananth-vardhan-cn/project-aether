import React, { useState } from 'react';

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
    onSignUp: (email: string, password: string) => Promise<void>;
    onGoogleSignIn: () => Promise<void>;
    context?: 'site' | 'studio';
}

export const AuthModal: React.FC<AuthModalProps> = ({
    isOpen,
    onClose,
    onSignIn,
    onSignUp,
    onGoogleSignIn,
    context = 'studio',
}) => {
    const [isSignUp, setIsSignUp] = useState(false);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setLoading(true);

        try {
            if (isSignUp) {
                await onSignUp(email, password);
            } else {
                await onSignIn(email, password);
            }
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

    return (
        <Dialog
            open={isOpen}
            onOpenChange={(open) => {
                if (!open) onClose();
            }}
        >
            <DialogContent className={`${context === 'site' ? 'auth-modal ' : ''}sm:max-w-md`} showCloseButton={false}>
                <DialogHeader className="auth-modal__header gap-1">
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            <DialogTitle className="auth-modal__title">
                                {isSignUp ? 'Create Account' : 'Welcome Back'}
                            </DialogTitle>
                            <DialogDescription className="auth-modal__description">
                                {isSignUp
                                    ? 'Sign up to save your projects to the cloud'
                                    : 'Sign in to access your projects'}
                            </DialogDescription>
                        </div>
                        <Button type="button" variant="ghost" size="icon" onClick={onClose} className="auth-modal__close">
                            <Icons.X size={18} />
                            <span className="sr-only">Close</span>
                        </Button>
                    </div>
                </DialogHeader>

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
                                placeholder="••••••••"
                                className="auth-modal__input"
                            />
                        </div>

                        {error ? (
                            <div className="auth-modal__error border-destructive/30 bg-destructive/10 text-destructive rounded-md border px-3 py-2 text-sm">
                                {error}
                            </div>
                        ) : null}

                        <Button type="submit" disabled={loading} className="auth-modal__submit w-full">
                            {loading ? 'Loading…' : isSignUp ? 'Create Account' : 'Sign In'}
                        </Button>
                    </form>

                    <p className="auth-modal__switch text-muted-foreground text-center text-sm">
                        {isSignUp ? 'Already have an account?' : "Don't have an account?"}{' '}
                        <Button
                            type="button"
                            variant="link"
                            className="auth-modal__switch-link h-auto px-1"
                            onClick={() => setIsSignUp(!isSignUp)}
                        >
                            {isSignUp ? 'Sign In' : 'Sign Up'}
                        </Button>
                    </p>
                </div>
            </DialogContent>
        </Dialog>
    );
};

