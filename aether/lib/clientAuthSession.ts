import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from './supabase';

type ClientAuthSession = {
    session: Session | null;
    accessToken: string | null;
    userId: string | null;
};

const REFRESH_THRESHOLD_SECONDS = 30;
const EMPTY_SESSION_TTL_MS = 10_000;

let cachedSession: Session | null = null;
let cacheUpdatedAtMs = 0;
let hasSessionSnapshot = false;
let inflight: Promise<Session | null> | null = null;
let listenerInitialized = false;

function mapSession(session: Session | null): ClientAuthSession {
    return {
        session,
        accessToken: session?.access_token ?? null,
        userId: session?.user?.id ?? null,
    };
}

function shouldRefresh(session: Session | null) {
    if (!session) return false;
    const nowSec = Math.floor(Date.now() / 1000);
    const expiresAt = typeof session.expires_at === 'number' ? session.expires_at : null;
    return Boolean(expiresAt && expiresAt < nowSec + REFRESH_THRESHOLD_SECONDS);
}

function saveSessionSnapshot(session: Session | null) {
    cachedSession = session;
    cacheUpdatedAtMs = Date.now();
    hasSessionSnapshot = true;
}

async function loadSessionFromSupabase() {
    const { data: { session } } = await supabase.auth.getSession();
    saveSessionSnapshot(session ?? null);
    return session ?? null;
}

async function ensureFreshSession() {
    const baseSession = cachedSession ?? await loadSessionFromSupabase();
    if (!shouldRefresh(baseSession)) {
        return baseSession;
    }

    const refreshed = await supabase.auth.refreshSession().catch(() => null);
    const refreshedSession = refreshed?.data?.session ?? baseSession;
    saveSessionSnapshot(refreshedSession ?? null);
    return refreshedSession ?? null;
}

function initAuthListener() {
    if (listenerInitialized || !isSupabaseConfigured) return;
    listenerInitialized = true;

    supabase.auth.onAuthStateChange((_event, session) => {
        saveSessionSnapshot(session ?? null);
    });
}

export async function getClientAuthSession(): Promise<ClientAuthSession> {
    if (!isSupabaseConfigured) return mapSession(null);
    initAuthListener();

    const now = Date.now();
    if (cachedSession && !shouldRefresh(cachedSession)) {
        return mapSession(cachedSession);
    }

    if (!cachedSession && hasSessionSnapshot && now - cacheUpdatedAtMs < EMPTY_SESSION_TTL_MS) {
        return mapSession(null);
    }

    if (!inflight) {
        inflight = ensureFreshSession().finally(() => {
            inflight = null;
        });
    }
    const session = await inflight;
    return mapSession(session);
}

