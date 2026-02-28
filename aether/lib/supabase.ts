import { createClient } from '@supabase/supabase-js';

const supabaseUrl =
    ((process.env.NEXT_PUBLIC_SUPABASE_URL as string | undefined) ?? '').trim();
const supabaseAnonKey =
    ((process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string | undefined) ?? '').trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

if (!isSupabaseConfigured) {
    console.warn('Supabase credentials not found. Cloud features disabled.');
}

export const supabase = createClient(
    supabaseUrl || 'http://localhost',
    supabaseAnonKey || 'public-anon-key'
);

export interface ProjectRow {
    id: string;
    user_id: string;
    name: string;
    files: Array<{ name: string; content: string; type: string }>;
    preview_code: string;
    thumbnail_path?: string | null;
    messages: Array<{
        id: string;
        role: 'user' | 'assistant' | 'system';
        content: string;
        timestamp: number;
        isError?: boolean;
    }>;
    share_id: string | null;            // Unique ID for public sharing
    is_public: boolean;                 // Whether project is publicly accessible
    is_pinned: boolean;                 // Whether project is pinned to top
    pinned_at: string | null;           // When project was pinned
    created_at: string;
    updated_at: string;
}
