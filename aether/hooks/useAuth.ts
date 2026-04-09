import { useCallback, useEffect, useSyncExternalStore } from 'react';
import * as Sentry from '@sentry/nextjs';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { getClientAuthSession } from '../lib/clientAuthSession';
import type { User, Session } from '@supabase/supabase-js';
import {
    capturePostHogEvent,
    identifyPostHogUser,
    resetPostHogUser,
} from '@/lib/posthog-client';

export type UserProfile = {
    fullName?: string;
    avatarUrl?: string;
    bio?: string;
    website?: string;
    location?: string;
    slug?: string;
};

interface AuthState {
    user: User | null;
    session: Session | null;
    profile: UserProfile | null;
    loading: boolean;
    authRedirectFeedback: {
        title: string;
        message: string;
        email: string | null;
    } | null;
}

const INITIAL_AUTH_STATE: AuthState = {
    user: null,
    session: null,
    profile: null,
    loading: isSupabaseConfigured,
    authRedirectFeedback: null,
};

let authStateSnapshot: AuthState = INITIAL_AUTH_STATE;
const authListeners = new Set<() => void>();
let authStoreStarted = false;
let activeUserId: string | null = null;
let profileRequestId = 0;
let authRedirectHandled = false;
const GOOGLE_SIGN_IN_PENDING_STORAGE_KEY = 'aether:auth:google-sign-in-pending';
const PENDING_VERIFICATION_EMAIL_STORAGE_KEY = 'aether:auth:pending-verification-email';

function asString(value: unknown) {
    return typeof value === 'string' ? value : value == null ? '' : String(value);
}

function getEmailDomain(value: string) {
    const normalized = String(value || '').trim().toLowerCase();
    if (!normalized) return '';
    const atIndex = normalized.lastIndexOf('@');
    return (atIndex >= 0 ? normalized.slice(atIndex + 1) : normalized).trim();
}

function pickAvatarUrl(user: User) {
    const meta = (user.user_metadata || {}) as Record<string, unknown>;
    return (
        asString(meta['avatar_url']).trim() ||
        asString(meta['picture']).trim() ||
        asString(meta['avatar']).trim() ||
        undefined
    );
}

function pickFullName(user: User) {
    const meta = (user.user_metadata || {}) as Record<string, unknown>;
    return (
        asString(meta['full_name']).trim() ||
        asString(meta['name']).trim() ||
        asString(meta['preferred_username']).trim() ||
        undefined
    );
}

function buildPostHogUserProperties(user: User, profile?: UserProfile | null) {
    const fullName = profile?.fullName || pickFullName(user);
    const avatarUrl = profile?.avatarUrl || pickAvatarUrl(user);
    const website = asString(profile?.website).trim() || undefined;
    const location = asString(profile?.location).trim() || undefined;
    const slug = asString(profile?.slug).trim() || undefined;

    return {
        email: asString(user.email).trim() || undefined,
        full_name: fullName,
        avatar_url: avatarUrl,
        website,
        location,
        profile_slug: slug,
    };
}

function clearPendingGoogleSignInFlag() {
    if (typeof window === 'undefined') return;
    window.sessionStorage.removeItem(GOOGLE_SIGN_IN_PENDING_STORAGE_KEY);
}

function setPendingVerificationEmail(email: string) {
    if (typeof window === 'undefined') return;
    const normalized = String(email || '').trim().toLowerCase();
    if (!normalized) return;
    window.sessionStorage.setItem(PENDING_VERIFICATION_EMAIL_STORAGE_KEY, normalized);
}

function getPendingVerificationEmail() {
    if (typeof window === 'undefined') return null;
    const value = window.sessionStorage.getItem(PENDING_VERIFICATION_EMAIL_STORAGE_KEY);
    return value ? value.trim().toLowerCase() : null;
}

function clearPendingVerificationEmail() {
    if (typeof window === 'undefined') return;
    window.sessionStorage.removeItem(PENDING_VERIFICATION_EMAIL_STORAGE_KEY);
}

function setAuthRedirectFeedback(feedback: AuthState['authRedirectFeedback']) {
    setAuthStateSnapshot((prev) => ({
        ...prev,
        authRedirectFeedback: feedback,
    }));
}

function clearAuthRedirectFeedbackState() {
    setAuthRedirectFeedback(null);
}

function buildAuthRedirectFeedback(errorLike?: unknown) {
    const rawMessage =
        errorLike instanceof Error
            ? errorLike.message
            : typeof errorLike === 'string'
                ? errorLike
                : '';
    const normalized = rawMessage.trim().toLowerCase();
    const outdatedLink =
        normalized.includes('expired') ||
        normalized.includes('invalid') ||
        normalized.includes('token') ||
        normalized.includes('otp') ||
        normalized.includes('flow state') ||
        normalized.includes('already been used');

    return {
        title: outdatedLink ? 'Verification Link Expired' : 'Verification Link Error',
        message: outdatedLink
            ? 'That verification link is no longer valid. Use the latest email we sent, or request a new one below.'
            : 'We could not verify that email link. Use the latest email we sent, or request a new one below.',
        email: getPendingVerificationEmail(),
    };
}

function maybeCapturePendingGoogleSignIn(user: User | null) {
    if (typeof window === 'undefined' || !user) return;
    if (window.sessionStorage.getItem(GOOGLE_SIGN_IN_PENDING_STORAGE_KEY) !== 'true') return;
    capturePostHogEvent('login_completed', {
        method: 'google',
        user_id: user.id,
    });
    clearPendingGoogleSignInFlag();
}

function getAuthSnapshot() {
    return authStateSnapshot;
}

function emitAuthChange() {
    authListeners.forEach((listener) => listener());
}

function setAuthStateSnapshot(nextState: AuthState | ((prev: AuthState) => AuthState)) {
    authStateSnapshot =
        typeof nextState === 'function'
            ? nextState(authStateSnapshot)
            : nextState;
    emitAuthChange();
}

function subscribeToAuth(listener: () => void) {
    authListeners.add(listener);
    return () => {
        authListeners.delete(listener);
    };
}

async function loadProfile(session: Session | null, requestId: number) {
    const user = session?.user ?? null;
    if (!user) {
        setAuthStateSnapshot((prev) => ({ ...prev, profile: null }));
        return;
    }

    const fallbackProfile: UserProfile = {
        fullName: pickFullName(user),
        avatarUrl: pickAvatarUrl(user),
    };

    try {
        const { data, error } = await supabase
            .from('profiles')
            .select('full_name,avatar_url,bio,website,location,slug')
            .eq('id', user.id)
            .maybeSingle();
        if (error) throw error;

        const dbFullName = asString((data as Record<string, unknown> | null)?.['full_name']).trim() || undefined;
        const dbAvatarUrl = asString((data as Record<string, unknown> | null)?.['avatar_url']).trim() || undefined;
        const dbBio = asString((data as Record<string, unknown> | null)?.['bio']).trim() || undefined;
        const dbWebsite = asString((data as Record<string, unknown> | null)?.['website']).trim() || undefined;
        const dbLocation = asString((data as Record<string, unknown> | null)?.['location']).trim() || undefined;
        const dbSlug = asString((data as Record<string, unknown> | null)?.['slug']).trim() || undefined;

        const merged: UserProfile = {
            fullName: dbFullName || fallbackProfile.fullName,
            avatarUrl: dbAvatarUrl || fallbackProfile.avatarUrl,
            bio: dbBio,
            website: dbWebsite,
            location: dbLocation,
            slug: dbSlug,
        };

        if (profileRequestId !== requestId || activeUserId !== user.id) {
            return;
        }
        setAuthStateSnapshot((prev) => ({ ...prev, profile: merged }));
        identifyPostHogUser(user.id, buildPostHogUserProperties(user, merged));

        // Fill missing fields in the DB from OAuth metadata so the UI doesn't feel empty.
        const updates: Record<string, string> = {};
        if (!dbFullName && fallbackProfile.fullName) updates['full_name'] = fallbackProfile.fullName;
        if (!dbAvatarUrl && fallbackProfile.avatarUrl) updates['avatar_url'] = fallbackProfile.avatarUrl;
        if (Object.keys(updates).length) {
            await supabase.from('profiles').update(updates).eq('id', user.id);
        }
    } catch {
        // If profile fetch/update fails (RLS, offline, etc.), still show metadata-based avatar/name.
        if (profileRequestId !== requestId || activeUserId !== user.id) {
            return;
        }
        setAuthStateSnapshot((prev) => ({ ...prev, profile: fallbackProfile }));
        identifyPostHogUser(user.id, buildPostHogUserProperties(user, fallbackProfile));
    }
}

function applySession(session: Session | null) {
    const nextUserId = session?.user?.id ?? null;
    activeUserId = nextUserId;
    profileRequestId += 1;
    const requestId = profileRequestId;

    Sentry.setUser(nextUserId ? { id: nextUserId } : null);
    if (session?.user) {
        clearPendingVerificationEmail();
        clearAuthRedirectFeedbackState();
        identifyPostHogUser(session.user.id, buildPostHogUserProperties(session.user));
        maybeCapturePendingGoogleSignIn(session.user);
    } else {
        resetPostHogUser();
        clearPendingGoogleSignInFlag();
    }

    setAuthStateSnapshot((prev) => ({
        ...prev,
        user: session?.user ?? null,
        session,
        profile: prev.user?.id === nextUserId ? prev.profile : null,
        loading: false,
    }));

    void loadProfile(session, requestId);
}

function refreshAuthProfile() {
    void getClientAuthSession()
        .then(({ session }) => {
            applySession(session);
        })
        .catch(() => {
            applySession(null);
        });
}

async function consumeAuthRedirectIfPresent() {
    if (typeof window === 'undefined' || authRedirectHandled) return;
    authRedirectHandled = true;

    const currentUrl = new URL(window.location.href);
    const hashValue = currentUrl.hash.startsWith('#') ? currentUrl.hash.slice(1) : currentUrl.hash;
    const hashParams = new URLSearchParams(hashValue);
    const searchHasAuthParams =
        currentUrl.searchParams.has('code') ||
        currentUrl.searchParams.has('token_hash') ||
        currentUrl.searchParams.has('type') ||
        currentUrl.searchParams.has('error') ||
        currentUrl.searchParams.has('error_code') ||
        currentUrl.searchParams.has('error_description') ||
        currentUrl.searchParams.has('next') ||
        currentUrl.searchParams.has('redirect_to');
    const hashHasClearableAuthParams =
        hashParams.has('token_hash') ||
        hashParams.has('type') ||
        hashParams.has('error') ||
        hashParams.has('error_code') ||
        hashParams.has('error_description');
    const code = currentUrl.searchParams.get('code');
    const tokenHash = currentUrl.searchParams.get('token_hash') || hashParams.get('token_hash');
    const type = currentUrl.searchParams.get('type') || hashParams.get('type');
    const redirectError =
        currentUrl.searchParams.get('error_description') ||
        currentUrl.searchParams.get('error') ||
        currentUrl.searchParams.get('error_code') ||
        hashParams.get('error_description') ||
        hashParams.get('error') ||
        hashParams.get('error_code');

    try {
        if (redirectError) {
            setAuthRedirectFeedback(buildAuthRedirectFeedback(redirectError));
        } else if (code) {
            const { data, error } = await supabase.auth.exchangeCodeForSession(code);
            if (error) throw error;
            applySession(data.session ?? null);
        } else if (tokenHash && type) {
            const normalizedType = type === 'signup' ? 'signup' : null;
            if (normalizedType) {
                const { data, error } = await supabase.auth.verifyOtp({
                    token_hash: tokenHash,
                    type: normalizedType,
                });
                if (error) throw error;
                applySession(data.session ?? null);
            }
        }
    } catch (error) {
        setAuthRedirectFeedback(buildAuthRedirectFeedback(error));
        refreshAuthProfile();
    } finally {
        if (searchHasAuthParams || hashHasClearableAuthParams) {
            currentUrl.searchParams.delete('code');
            currentUrl.searchParams.delete('token_hash');
            currentUrl.searchParams.delete('type');
            currentUrl.searchParams.delete('next');
            currentUrl.searchParams.delete('redirect_to');
            currentUrl.searchParams.delete('error');
            currentUrl.searchParams.delete('error_code');
            currentUrl.searchParams.delete('error_description');
            if (hashHasClearableAuthParams) {
                hashParams.delete('token_hash');
                hashParams.delete('type');
                hashParams.delete('error');
                hashParams.delete('error_code');
                hashParams.delete('error_description');
            }

            const nextHash = hashParams.toString();
            window.history.replaceState(
                {},
                '',
                `${currentUrl.pathname}${currentUrl.search}${nextHash ? `#${nextHash}` : ''}`
            );
        }
    }
}

function startAuthStore() {
    if (authStoreStarted) return;
    authStoreStarted = true;

    if (!isSupabaseConfigured) {
        setAuthStateSnapshot({
            user: null,
            session: null,
            profile: null,
            loading: false,
            authRedirectFeedback: null,
        });
        return;
    }

    if (typeof window !== 'undefined') {
        void consumeAuthRedirectIfPresent().finally(() => {
            refreshAuthProfile();
        });
    } else {
        refreshAuthProfile();
    }

    supabase.auth.onAuthStateChange((_event, session) => {
        applySession(session);
    });

    if (typeof window !== 'undefined') {
        window.addEventListener('auth:refresh-profile', refreshAuthProfile);
    }
}

export function useAuth() {
    const authState = useSyncExternalStore(subscribeToAuth, getAuthSnapshot, getAuthSnapshot);

    useEffect(() => {
        startAuthStore();
    }, []);

    const signUp = useCallback(async (email: string, password: string) => {
        if (!isSupabaseConfigured) {
            throw new Error('Supabase is not configured.');
        }

        const normalizedEmail = String(email || '').trim().toLowerCase();
        const response = await fetch('/api/auth/signup', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                email: normalizedEmail,
                password,
            }),
        });

        const payload = (await response.json().catch(() => null)) as null | {
            error?: unknown;
            code?: unknown;
            requiresEmailVerification?: unknown;
        };

        if (!response.ok) {
            const code = String(payload?.code || '').trim().toUpperCase();
            if (code === 'DISPOSABLE_EMAIL_NOT_ALLOWED') {
                capturePostHogEvent('signup_blocked_disposable_email', {
                    method: 'email_password',
                    email_domain: getEmailDomain(normalizedEmail) || undefined,
                });
            }
            const error = new Error(
                typeof payload?.error === 'string' && payload.error.trim()
                    ? payload.error
                    : 'Unable to create your account.'
            ) as Error & { code?: string };
            if (code) error.code = code;
            throw error;
        }

        capturePostHogEvent('signup_completed', {
            method: 'email_password',
        });
        if (Boolean(payload?.requiresEmailVerification)) {
            setPendingVerificationEmail(normalizedEmail);
            clearAuthRedirectFeedbackState();
        }
        return {
            requiresEmailVerification: Boolean(payload?.requiresEmailVerification),
        };
    }, []);

    const resendConfirmationEmail = useCallback(async (email: string) => {
        if (!isSupabaseConfigured) {
            throw new Error('Supabase is not configured.');
        }
        const normalizedEmail = String(email || '').trim().toLowerCase();
        if (!normalizedEmail) {
            throw new Error('Email is required.');
        }

        const redirectTo =
            typeof window !== 'undefined' ? `${window.location.origin}/studio` : undefined;
        const { error } = await supabase.auth.resend({
            type: 'signup',
            email: normalizedEmail,
            options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
        });
        if (error) throw error;
        setPendingVerificationEmail(normalizedEmail);
    }, []);

    const signIn = useCallback(async (email: string, password: string) => {
        if (!isSupabaseConfigured) {
            throw new Error('Supabase is not configured.');
        }
        const { error } = await supabase.auth.signInWithPassword({
            email,
            password,
        });
        if (error) throw error;
        capturePostHogEvent('login_completed', {
            method: 'password',
        });
    }, []);

    const signInWithGoogle = useCallback(async () => {
        if (!isSupabaseConfigured) {
            throw new Error('Supabase is not configured.');
        }
        if (typeof window !== 'undefined') {
            window.sessionStorage.setItem(GOOGLE_SIGN_IN_PENDING_STORAGE_KEY, 'true');
        }
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: `${window.location.origin}/studio`,
            },
        });
        if (error) {
            clearPendingGoogleSignInFlag();
            throw error;
        }
    }, []);

    const signOut = useCallback(async () => {
        if (!isSupabaseConfigured) {
            throw new Error('Supabase is not configured.');
        }
        const { error } = await supabase.auth.signOut();
        clearPendingGoogleSignInFlag();
        if (error) throw error;
    }, []);

    return {
        user: authState.user,
        session: authState.session,
        profile: authState.profile,
        loading: authState.loading,
        authRedirectFeedback: authState.authRedirectFeedback,
        isAuthenticated: !!authState.user,
        signUp,
        resendConfirmationEmail,
        signIn,
        signInWithGoogle,
        signOut,
        clearAuthRedirectFeedback: clearAuthRedirectFeedbackState,
    };
}
