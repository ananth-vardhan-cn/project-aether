import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

import { getDisposableEmailSignupError, normalizeEmailAddress } from "@/lib/signup-email-policy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function getSupabaseUrl() {
  return String(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "").trim();
}

function getSupabaseAnonKey() {
  return String(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || "").trim();
}

function buildEmailRedirectUrl(request: Request) {
  const configuredBase =
    String(process.env.NEXT_PUBLIC_APP_URL || "").trim()
    || String(process.env.NEXT_PUBLIC_SITE_URL || "").trim();

  const baseUrl = (() => {
    if (configuredBase) return configuredBase;
    try {
      return new URL(request.url).origin;
    } catch {
      return "http://localhost:3000";
    }
  })();

  return new URL("/studio", baseUrl).toString();
}

export async function POST(request: Request) {
  const supabaseUrl = getSupabaseUrl();
  const supabaseAnonKey = getSupabaseAnonKey();
  if (!supabaseUrl || !supabaseAnonKey) {
    return NextResponse.json(
      { error: "Auth is not configured right now.", code: "AUTH_NOT_CONFIGURED" },
      { status: 500 }
    );
  }

  let body: { email?: unknown; password?: unknown } | null = null;
  try {
    body = (await request.json()) as { email?: unknown; password?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Invalid signup request.", code: "INVALID_REQUEST" },
      { status: 400 }
    );
  }

  const email = normalizeEmailAddress(String(body?.email || ""));
  const password = String(body?.password || "");

  if (!email || !password) {
    return NextResponse.json(
      { error: "Email and password are required.", code: "INVALID_REQUEST" },
      { status: 400 }
    );
  }

  const disposableEmailError = getDisposableEmailSignupError(email);
  if (disposableEmailError) {
    return NextResponse.json(
      {
        error: disposableEmailError,
        code: "DISPOSABLE_EMAIL_NOT_ALLOWED",
      },
      { status: 400 }
    );
  }

  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: buildEmailRedirectUrl(request),
    },
  });

  if (error) {
    return NextResponse.json(
      {
        error: error.message || "Unable to create your account.",
        code: "SIGNUP_FAILED",
      },
      { status: 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    requiresEmailVerification: !data.session,
  });
}
