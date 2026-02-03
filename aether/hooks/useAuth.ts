import { useState, useEffect, useCallback } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { User, Session } from '@supabase/supabase-js';

interface AuthState {
    user: User | null;
    session: Session | null;
    loading: boolean;
}

export function useAuth() {
    const [authState, setAuthState] = useState<AuthState>({
        user: null,
        session: null,
        loading: true,
    });

    useEffect(() => {
        if (!isSupabaseConfigured) {
            setAuthState({ user: null, session: null, loading: false });
            return;
        }
        // Get initial session
        supabase.auth.getSession().then(({ data: { session } }) => {
            setAuthState({
                user: session?.user ?? null,
                session,
                loading: false,
            });
        });

        // Listen for auth changes
        const { data: { subscription } } = supabase.auth.onAuthStateChange(
            (_event, session) => {
                setAuthState({
                    user: session?.user ?? null,
                    session,
                    loading: false,
                });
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
        loading: authState.loading,
        isAuthenticated: !!authState.user,
        signUp,
        signIn,
        signInWithGoogle,
        signOut,
    };
}
