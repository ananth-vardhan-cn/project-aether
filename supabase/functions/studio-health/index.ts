// Supabase Edge Function: Studio Health Check
// Deploy with:
//   supabase functions deploy studio-health --no-verify-jwt --project-ref <ref>
//
// Purpose:
// - Validate DB schema expectations used by Studio (tables/columns/RPC).
// - Validate auth token is accepted by Supabase Auth.
//
// This endpoint intentionally returns actionable, developer-facing diagnostics.

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";

const ALLOWED_ORIGINS = [
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

function getCorsHeaders(origin: string | null): Record<string, string> {
  const allowedOrigin = origin && ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Credentials": "true",
  };
}

type CheckResult = {
  name: string;
  ok: boolean;
  detail?: string;
};

serve(async (req) => {
  const origin = req.headers.get("Origin");
  const corsHeaders = getCorsHeaders(origin);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !supabaseServiceKey) {
      return new Response(
        JSON.stringify({ error: "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY env vars." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const token = authHeader.replace("Bearer ", "");
    const { data: { user }, error: userError } = await supabase.auth.getUser(token);
    if (userError || !user) {
      return new Response(
        JSON.stringify({ error: userError?.message || "Invalid user session" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const checks: CheckResult[] = [];

    // 1) user_api_keys table + columns used by Studio
    {
      const { error } = await supabase
        .from("user_api_keys")
        .select("provider, user_id, encrypted_key, secret_id")
        .eq("user_id", user.id)
        .limit(1);

      checks.push({
        name: "db.user_api_keys.columns",
        ok: !error,
        detail: error?.message,
      });
    }

    // 2) projects table columns used by Studio
    {
      const { error } = await supabase
        .from("projects")
        .select("id, user_id, name, files, preview_code, messages, share_id, is_public, is_pinned, pinned_at, created_at, updated_at")
        .eq("user_id", user.id)
        .limit(1);

      checks.push({
        name: "db.projects.columns",
        ok: !error,
        detail: error?.message,
      });
    }

    // 3) generation_sessions table presence (used by realtime mode)
    {
      const { error } = await supabase
        .from("generation_sessions")
        .select("id, user_id, status, steps, build_plan, error_message, updated_at")
        .eq("user_id", user.id)
        .limit(1);

      checks.push({
        name: "db.generation_sessions.columns",
        ok: !error,
        detail: error?.message,
      });
    }

    // 4) generation_jobs table presence (used by job orchestration mode)
    {
      const { error } = await supabase
        .from("generation_jobs")
        .select("id, user_id, status, provider, model_id, created_at, updated_at")
        .eq("user_id", user.id)
        .limit(1);

      checks.push({
        name: "db.generation_jobs.columns",
        ok: !error,
        detail: error?.message,
      });
    }

    // 5) Vault RPC wrapper exists (generate-app may use it when secret_id is set)
    {
      const { error } = await supabase.rpc("read_vault_secret", {
        secret_id: crypto.randomUUID(),
      });

      // If wrapper exists, it should either return null/empty or error about missing row.
      // If it doesn't exist, Postgres will return a "function ... does not exist" error.
      const ok = !error || !String(error.message).includes("does not exist");

      checks.push({
        name: "rpc.read_vault_secret.exists",
        ok,
        detail: error?.message,
      });
    }

    const ok = checks.every((c) => c.ok);

    return new Response(
      JSON.stringify({
        ok,
        userId: user.id,
        checks,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown error";
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
