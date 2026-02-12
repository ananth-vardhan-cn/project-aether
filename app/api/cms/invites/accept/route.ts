import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return NextResponse.json(
      { error: 'Supabase server credentials are not configured.' },
      { status: 500 }
    );
  }

  const authHeader = request.headers.get('authorization') || '';
  if (!authHeader.toLowerCase().startsWith('bearer ')) {
    return NextResponse.json({ error: 'Missing auth token.' }, { status: 401 });
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authHeader } },
  });

  const {
    data: { user },
    error: userError,
  } = await userClient.auth.getUser();
  if (userError || !user) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const payload = (await request.json().catch(() => ({}))) as { token?: string };
  const token = String(payload?.token || '').trim();
  if (!token) {
    return NextResponse.json({ error: 'Invite token is required.' }, { status: 400 });
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: inviteRow, error: inviteError } = await admin
    .from('cms_invites')
    .select('id, project_id, email, role, status')
    .eq('invite_token', token)
    .maybeSingle();
  if (inviteError) {
    return NextResponse.json({ error: inviteError.message }, { status: 500 });
  }
  if (!inviteRow) {
    return NextResponse.json({ error: 'Invite not found.' }, { status: 404 });
  }

  const inviteEmail = String(inviteRow.email || '').trim().toLowerCase();
  const userEmail = String(user.email || '').trim().toLowerCase();
  if (!inviteEmail || !userEmail || inviteEmail !== userEmail) {
    return NextResponse.json({ error: 'Invite does not match your account.' }, { status: 403 });
  }

  const status = String(inviteRow.status || 'pending');
  if (status === 'revoked') {
    return NextResponse.json({ error: 'Invite has been revoked.' }, { status: 403 });
  }

  if (status !== 'accepted') {
    const { error: updateError } = await admin
      .from('cms_invites')
      .update({
        status: 'accepted',
        accepted_by: user.id,
        accepted_at: new Date().toISOString(),
      })
      .eq('id', inviteRow.id);
    if (updateError) {
      return NextResponse.json({ error: updateError.message }, { status: 500 });
    }
  }

  return NextResponse.json({
    projectId: String(inviteRow.project_id || ''),
    role: String(inviteRow.role || 'viewer'),
    status: 'accepted',
  });
}
