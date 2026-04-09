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
}

const INITIAL_AUTH_STATE: AuthState = {
    user: null,
    session: null,
    profile: null,
    loading: isSupabaseConfigured,
};

let authStateSnapshot: AuthState = INITIAL_AUTH_STATE;
const authListeners = new Set<() => void>();
let authStoreStarted = false;
let activeUserId: string | null = null;
let profileRequestId = 0;
const GOOGLE_SIGN_IN_PENDING_STORAGE_KEY = 'aether:auth:google-sign-in-pending';

function asString(value: unknown) {
    return typeof value === 'string' ? value : value == null ? '' : String(value);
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

function startAuthStore() {
    if (authStoreStarted) return;
    authStoreStarted = true;

    if (!isSupabaseConfigured) {
        setAuthStateSnapshot({ user: null, session: null, profile: null, loading: false });
        return;
    }

    refreshAuthProfile();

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
        const { error } = await supabase.auth.signUp({
            email,
            password,
        });
        if (error) throw error;
        capturePostHogEvent('signup_completed', {
            method: 'email_password',
        });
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
        isAuthenticated: !!authState.user,
        signUp,
        signIn,
        signInWithGoogle,
        signOut,
    };
}
