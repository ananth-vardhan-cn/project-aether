import 'server-only';

import { createClient, type User } from '@supabase/supabase-js';
import type { SupabaseDatabase } from "@/lib/supabase-types";

type SupabaseAdmin = ReturnType<typeof createClient<SupabaseDatabase>>;

function getSupabaseUrl() {
  return (
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    ''
  );
}

function getSupabaseServiceRoleKey() {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SERVICE_KEY ||
    ''
  );
}

export function getSupabaseAdminClient(): SupabaseAdmin {
  const url = getSupabaseUrl();
  const key = getSupabaseServiceRoleKey();
  if (!url || !key) {
    throw new Error('Server is not configured.');
  }

  return createClient<SupabaseDatabase>(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function requireSupabaseUser(request: Request): Promise<User> {
  const header = request.headers.get('authorization') || '';
  const match = header.match(/^Bearer\s+(.+)$/i);
  const token = match?.[1]?.trim();
  if (!token) {
    throw new Error('Unauthorized.');
  }

  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) {
    throw new Error('Unauthorized.');
  }
  return data.user;
}
