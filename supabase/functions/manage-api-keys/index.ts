// Supabase Edge Function: Manage API Keys (BYOK)
// Deploy with: npx supabase functions deploy manage-api-keys
//
// Stores keys in `public.user_api_keys.encrypted_key` (base64).
// Supports legacy rows with `secret_id` (Vault) for backward compatibility.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

type Action = 'check' | 'save' | 'delete';
type Provider = 'gemini' | 'anthropic' | 'openai';

interface RequestBody {
    action: Action;
    provider: Provider;
    apiKey?: string;
}

serve(async (req) => {
    // Handle CORS
    if (req.method === 'OPTIONS') {
        return new Response('ok', { headers: corsHeaders });
    }

    try {
        // 1. Auth Check
        const authHeader = req.headers.get('Authorization');
        if (!authHeader) {
            return new Response(
                JSON.stringify({ error: 'Unauthorized' }),
                { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
        }

        const supabaseUrl = Deno.env.get('SUPABASE_URL');
        const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');

        if (!supabaseUrl || !supabaseAnonKey) {
            return new Response(
                JSON.stringify({ error: 'Supabase environment is not configured for this function.' }),
                { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
        }

        // Use anon key + user's JWT so all reads/writes are protected by RLS.
        // This avoids relying on service role env injection for simple BYOK storage.
        const supabase = createClient(supabaseUrl, supabaseAnonKey, {
            global: {
                headers: { Authorization: authHeader },
            },
        });

        const { data: { user }, error: authError } = await supabase.auth.getUser();

        if (authError || !user) {
            return new Response(
                JSON.stringify({ error: authError?.message || 'Unauthorized' }),
                { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
        }

        // 2. Parse Request
        const { action, provider, apiKey } = await req.json() as RequestBody;

        if (!['gemini', 'anthropic', 'openai'].includes(provider)) {
            return new Response(
                JSON.stringify({ error: 'Invalid provider' }),
                { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
        }

        // 3. Handle Actions
        if (action === 'check') {
            // Check which keys exist for this user
            const { data: keys, error: fetchError } = await supabase
                .from('user_api_keys')
                .select('provider, encrypted_key, secret_id')
                .eq('user_id', user.id);

            if (fetchError) throw fetchError;

            const configured = {
                gemini: keys?.some(k => k.provider === 'gemini' && (k.encrypted_key || k.secret_id)) || false,
                anthropic: keys?.some(k => k.provider === 'anthropic' && (k.encrypted_key || k.secret_id)) || false,
                openai: keys?.some(k => k.provider === 'openai' && (k.encrypted_key || k.secret_id)) || false,
            };

            return new Response(
                JSON.stringify({ configured }),
                { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
        }

        if (action === 'save') {
            if (!apiKey) {
                return new Response(
                    JSON.stringify({ error: 'API key required' }),
                    { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
                );
            }

            // Base64 encode for storage in `encrypted_key`.
            const encodedKey = btoa(apiKey);

            // Some deployments still have `secret_id` as NOT NULL (older Vault schema).
            // To keep inserts working while preferring `encrypted_key`, we preserve the existing
            // secret_id (if any) or generate a placeholder UUID for new rows.
            const { data: existingRow } = await supabase
                .from('user_api_keys')
                .select('secret_id')
                .eq('user_id', user.id)
                .eq('provider', provider)
                .maybeSingle();

            const secretId = existingRow?.secret_id ?? crypto.randomUUID();

            // Upsert record in user_api_keys with the key stored directly
            const { error: dbError } = await supabase
                .from('user_api_keys')
                .upsert({
                    user_id: user.id,
                    provider,
                    encrypted_key: encodedKey,
                    secret_id: secretId,
                    updated_at: new Date().toISOString()
                }, { onConflict: 'user_id,provider' });

            if (dbError) {
                console.error('DB error:', dbError);
                return new Response(
                    JSON.stringify({ error: `Failed to save API key: ${dbError.message}` }),
                    { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
                );
            }

            return new Response(
                JSON.stringify({ success: true }),
                { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
        }

        if (action === 'delete') {
            // Delete from DB
            const { error: deleteError } = await supabase
                .from('user_api_keys')
                .delete()
                .eq('user_id', user.id)
                .eq('provider', provider);

            if (deleteError) {
                console.error('Delete error:', deleteError);
                throw deleteError;
            }

            return new Response(
                JSON.stringify({ success: true }),
                { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            );
        }

        return new Response(
            JSON.stringify({ error: 'Invalid action' }),
            { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );

    } catch (err: unknown) {
        console.error('Error:', err);
        const message = err instanceof Error ? err.message : 'Internal Server Error';
        return new Response(
            JSON.stringify({ error: message }),
            { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
    }
});
