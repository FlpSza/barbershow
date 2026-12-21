import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function respond(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return respond(405, { error: 'method_not_allowed' });

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error('Missing reset-barbershop configuration.');
    return respond(500, { error: 'reset_service_not_configured' });
  }

  const authorization = request.headers.get('Authorization');
  if (!authorization) return respond(401, { error: 'authentication_required' });

  let shopId: string;
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== 'object' || Array.isArray(body) || !('shopId' in body) || typeof body.shopId !== 'string') {
      return respond(400, { error: 'invalid_request_body' });
    }
    shopId = body.shopId.trim();
    if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(shopId)) {
      return respond(400, { error: 'invalid_shop_id' });
    }
  } catch {
    return respond(400, { error: 'invalid_request_body' });
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return respond(401, { error: 'invalid_session' });

  const { data: ownerMembership, error: ownerError } = await userClient
    .from('barbershop_members')
    .select('user_id')
    .eq('shop_id', shopId)
    .eq('user_id', userData.user.id)
    .eq('role', 'owner')
    .maybeSingle();
  if (ownerError) {
    console.error('Owner membership check failed:', ownerError.message);
    return respond(500, { error: 'owner_membership_check_failed' });
  }
  if (!ownerMembership) return respond(403, { error: 'owner_required' });

  const { data: staffMembers, error: staffError } = await serviceClient
    .from('barbershop_members')
    .select('user_id')
    .eq('shop_id', shopId)
    .eq('role', 'staff');
  if (staffError) {
    console.error('Staff account lookup failed:', staffError.message);
    return respond(500, { error: 'staff_account_lookup_failed' });
  }

  let deletedAccounts = 0;
  for (const member of staffMembers ?? []) {
    const { error: deleteError } = await serviceClient.auth.admin.deleteUser(member.user_id);
    if (deleteError) {
      const { data: existingUser, error: lookupError } = await serviceClient.auth.admin.getUserById(member.user_id);
      if (lookupError || existingUser.user) {
        console.error('Staff account deletion failed:', deleteError.message);
        return respond(502, {
          error: 'staff_account_deletion_failed',
          deletedAccounts,
          resetApplied: false,
        });
      }
    }
    deletedAccounts += 1;
  }

  const { error: resetError } = await userClient.rpc('reset_barbershop_for_reinvite', {
    p_shop_id: shopId,
  });
  if (resetError) {
    console.error('Barbershop reset failed after staff account deletion:', resetError.message);
    return respond(500, {
      error: 'barbershop_reset_failed',
      deletedAccounts,
      resetApplied: false,
    });
  }

  return respond(200, { success: true, deletedAccounts });
});
