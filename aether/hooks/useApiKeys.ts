import { useState, useCallback, useEffect } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { getClientAuthSession } from '../lib/clientAuthSession';

export type AIProvider = 'gemini' | 'anthropic' | 'openai';

interface ApiKeysState {
    gemini: boolean;
    anthropic: boolean;
    openai: boolean;
}

interface UseApiKeysReturn {
    configured: ApiKeysState;
    loading: boolean;
    error: string | null;
    saveApiKey: (provider: AIProvider, apiKey: string) => Promise<boolean>;
    deleteApiKey: (provider: AIProvider) => Promise<boolean>;
    refreshStatus: () => Promise<void>;
}

type UseApiKeysOptions = {
    enabled?: boolean;
};

export function useApiKeys(options?: UseApiKeysOptions): UseApiKeysReturn {
    const enabled = options?.enabled ?? true;
    const [configured, setConfigured] = useState<ApiKeysState>({
        gemini: false,
        anthropic: false,
        openai: false,
    });
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // Check which providers have API keys configured
    const refreshStatus = useCallback(async () => {
        if (!enabled) {
            setConfigured({ gemini: false, anthropic: false, openai: false });
            setError(null);
            return;
        }
        if (!isSupabaseConfigured) {
            setConfigured({ gemini: false, anthropic: false, openai: false });
            return;
        }
        try {
            const authSession = await getClientAuthSession();
            if (!authSession.session) {
                setConfigured({ gemini: false, anthropic: false, openai: false });
                return;
            }
            const { data, error: funcError } = await supabase.functions.invoke('manage-api-keys', {
                body: { action: 'check', provider: 'gemini' }, // provider is ignored for check
            });

            if (funcError) throw funcError;

            if (data.configured) {
                setConfigured(data.configured);
            }
        } catch (err: unknown) {
            const message = toSupabaseFunctionError(err);
            console.error('Error checking API keys:', err);
            setError(message);
        }
    }, [enabled]);

    // Load status on mount
    useEffect(() => {
        refreshStatus();
    }, [refreshStatus]);

    // Save an API key
    const saveApiKey = useCallback(async (provider: AIProvider, apiKey: string): Promise<boolean> => {
        if (!enabled) {
            setError('API key management is disabled.');
            return false;
        }
        setLoading(true);
        setError(null);

        try {
            await requireSupabaseSession();
            const { data, error: funcError } = await supabase.functions.invoke('manage-api-keys', {
                body: { action: 'save', provider, apiKey },
            });

            if (funcError) throw funcError;
            if (data.error) throw new Error(data.error);

            // Update local state
            setConfigured(prev => ({ ...prev, [provider]: true }));
            return true;
        } catch (err: unknown) {
            const message = toSupabaseFunctionError(err);
            setError(message);
            return false;
        } finally {
            setLoading(false);
        }
    }, [enabled]);

    // Delete an API key
    const deleteApiKey = useCallback(async (provider: AIProvider): Promise<boolean> => {
        if (!enabled) {
            setError('API key management is disabled.');
            return false;
        }
        setLoading(true);
        setError(null);

        try {
            await requireSupabaseSession();
            const { data, error: funcError } = await supabase.functions.invoke('manage-api-keys', {
                body: { action: 'delete', provider },
            });

            if (funcError) throw funcError;
            if (data.error) throw new Error(data.error);

            // Update local state
            setConfigured(prev => ({ ...prev, [provider]: false }));
            return true;
        } catch (err: unknown) {
            const message = toSupabaseFunctionError(err);
            setError(message);
            return false;
        } finally {
            setLoading(false);
        }
    }, [enabled]);

    return {
        configured,
        loading,
        error,
        saveApiKey,
        deleteApiKey,
        refreshStatus,
    };
}

function toSupabaseFunctionError(err: unknown) {
    if (err instanceof Error) {
        type ErrorWithContext = Error & { context?: { status?: unknown; body?: unknown } };
        const maybe = err as ErrorWithContext;
        const status = maybe.context?.status;
        const body = maybe.context?.body;
        const bodyText =
            typeof body === 'string' ? body : body ? JSON.stringify(body) : '';

        if (typeof status === 'number') {
            const parsed = safeJsonParse(bodyText);
            const detail =
                (parsed && typeof parsed === 'object' && 'error' in parsed && typeof parsed.error === 'string'
                    ? parsed.error
                    : bodyText) || err.message;
            return `Edge Function error (${status}): ${detail}`;
        }

        return err.message;
    }

    return 'Edge Function error';
}

async function requireSupabaseSession() {
    if (!isSupabaseConfigured) {
        throw new Error('Supabase is not configured.');
    }
    const { session } = await getClientAuthSession();
    if (!session) {
        throw new Error('Sign in to manage API keys.');
    }
    return session;
}

function safeJsonParse(value: string) {
    try {
        return JSON.parse(value);
    } catch {
        return null;
    }
}
