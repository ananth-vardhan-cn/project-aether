import { useState, useEffect, useCallback } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { User, Session } from '@supabase/supabase-js';

export type UserProfile = {
    fullName?: string;
    avatarUrl?: string;
};

interface AuthState {
    user: User | null;
    session: Session | null;
    profile: UserProfile | null;
    loading: boolean;
}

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

export function useAuth() {
    const [authState, setAuthState] = useState<AuthState>({
        user: null,
        session: null,
        profile: null,
        loading: true,
    });

    useEffect(() => {
        if (!isSupabaseConfigured) {
            setAuthState({ user: null, session: null, profile: null, loading: false });
            return;
        }

        const loadProfile = async (session: Session | null) => {
            const user = session?.user ?? null;
            if (!user) {
                setAuthState((prev) => ({ ...prev, profile: null }));
                return;
            }

            const fallbackProfile: UserProfile = {
                fullName: pickFullName(user),
                avatarUrl: pickAvatarUrl(user),
            };

            try {
                const { data, error } = await supabase
                    .from('profiles')
                    .select('full_name,avatar_url')
                    .eq('id', user.id)
                    .maybeSingle();
                if (error) throw error;

                const dbFullName = asString((data as Record<string, unknown> | null)?.['full_name']).trim() || undefined;
                const dbAvatarUrl = asString((data as Record<string, unknown> | null)?.['avatar_url']).trim() || undefined;

                const merged: UserProfile = {
                    fullName: dbFullName || fallbackProfile.fullName,
                    avatarUrl: dbAvatarUrl || fallbackProfile.avatarUrl,
                };

                setAuthState((prev) => ({ ...prev, profile: merged }));

                // Fill missing fields in the DB from OAuth metadata so the UI doesn't feel empty.
                const updates: Record<string, string> = {};
                if (!dbFullName && fallbackProfile.fullName) updates['full_name'] = fallbackProfile.fullName;
                if (!dbAvatarUrl && fallbackProfile.avatarUrl) updates['avatar_url'] = fallbackProfile.avatarUrl;
                if (Object.keys(updates).length) {
                    await supabase.from('profiles').update(updates).eq('id', user.id);
                }
            } catch {
                // If profile fetch/update fails (RLS, offline, etc.), still show metadata-based avatar/name.
                setAuthState((prev) => ({ ...prev, profile: fallbackProfile }));
            }
        };

        const applySession = (session: Session | null) => {
            setAuthState((prev) => ({
                ...prev,
                user: session?.user ?? null,
                session,
                profile: session?.user ? prev.profile : null,
                loading: false,
            }));
            void loadProfile(session);
        };

        // Get initial session
        supabase.auth.getSession().then(({ data: { session } }) => {
            applySession(session);
        });

        // Listen for auth changes
        const { data: { subscription } } = supabase.auth.onAuthStateChange(
            (_event, session) => {
                applySession(session);
            }
        );

        return () => subscription.unsubscribe();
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
    }, []);

    const signInWithGoogle = useCallback(async () => {
        if (!isSupabaseConfigured) {
            throw new Error('Supabase is not configured.');
        }
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: `${window.location.origin}/studio`,
            },
        });
        if (error) throw error;
    }, []);

    const signOut = useCallback(async () => {
        if (!isSupabaseConfigured) {
            throw new Error('Supabase is not configured.');
        }
        const { error } = await supabase.auth.signOut();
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
