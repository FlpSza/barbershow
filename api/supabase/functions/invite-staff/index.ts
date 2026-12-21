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
  const frontendUrl = Deno.env.get('FRONTEND_URL');
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !frontendUrl) {
    console.error('Missing invite-staff configuration.');
    return respond(500, { error: 'invite_service_not_configured' });
  }

  const authorization = request.headers.get('Authorization');
  if (!authorization) return respond(401, { error: 'authentication_required' });

  let body: { email?: string; shopId?: string; professionalId?: string; role?: string };
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return respond(400, { error: 'invalid_request_body' });
    }
    body = parsed as { email?: string; shopId?: string; professionalId?: string; role?: string };
  } catch {
    return respond(400, { error: 'invalid_request_body' });
  }

  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const shopId = typeof body.shopId === 'string' ? body.shopId.trim() : '';
  const professionalId = typeof body.professionalId === 'string' ? body.professionalId.trim() : '';
  const role = body.role ?? 'staff';
  if (role !== 'owner' && role !== 'staff') {
    return respond(400, { error: 'invalid_member_role' });
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !shopId || (role === 'staff' && !professionalId)) {
    return respond(400, { error: role === 'staff' ? 'email_shop_and_professional_required' : 'email_and_shop_required' });
  }

  let redirectTo: string;
  try {
    const redirect = new URL(frontendUrl);
    if (!['https:', 'http:'].includes(redirect.protocol)) throw new Error('Unsupported frontend URL protocol.');
    redirect.search = '?auth=password';
    redirect.hash = '';
    redirectTo = redirect.toString();
  } catch {
    console.error('FRONTEND_URL must be an absolute URL.');
    return respond(500, { error: 'invite_redirect_not_configured' });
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

  const { data: managerMembership, error: managerError } = await userClient
    .from('barbershop_members')
    .select('role')
    .eq('shop_id', shopId)
    .eq('user_id', userData.user.id)
    .maybeSingle();
  if (managerError) {
    console.error('Manager membership check failed:', managerError.message);
    return respond(500, { error: 'manager_membership_check_failed' });
  }
  if (managerMembership?.role !== 'owner') return respond(403, { error: 'owner_required' });

  if (role === 'staff') {
    const { data: stateRows, error: stateError } = await userClient.rpc('get_barbershop_state', {
      p_shop_id: shopId,
    });
    const stateRow = Array.isArray(stateRows) ? stateRows[0] : stateRows;
    if (stateError || !stateRow?.state?.pros?.some((person: { id?: string; active?: boolean }) =>
      person.id === professionalId && person.active === true,
    )) {
      return respond(400, { error: stateError?.message ?? 'professional_not_found' });
    }
  }

  const { data: existingUserId, error: lookupError } = await userClient.rpc('lookup_barbershop_user_by_email', {
    p_shop_id: shopId,
    p_email: email,
  });
  if (lookupError) {
    console.error('Existing account lookup failed:', lookupError.message);
    return respond(500, { error: 'account_lookup_failed' });
  }

  if (role === 'staff') {
    const { data: linkedProfessional, error: professionalError } = await serviceClient
      .from('barbershop_members')
      .select('user_id')
      .eq('shop_id', shopId)
      .eq('professional_id', professionalId)
      .maybeSingle();
    if (professionalError) {
      console.error('Professional assignment check failed:', professionalError.message);
      return respond(500, { error: 'professional_assignment_check_failed' });
    }
    if (linkedProfessional && linkedProfessional.user_id !== existingUserId) {
      return respond(409, { error: 'professional_already_linked' });
    }
  }

  if (existingUserId) {
    const { data: existingMembership, error: membershipError } = await serviceClient
      .from('barbershop_members')
      .select('shop_id, professional_id, role')
      .eq('user_id', existingUserId)
      .maybeSingle();
    if (membershipError) {
      console.error('Existing team membership check failed:', membershipError.message);
      return respond(500, { error: 'team_membership_check_failed' });
    }

    if (existingMembership) {
      if (existingMembership.shop_id !== shopId) {
        return respond(409, { error: 'account_already_linked' });
      }
      if (role === 'owner') {
        if (existingMembership.role === 'owner') {
          return respond(200, { invited: false, alreadyLinked: true, role });
        }
        const { data: promotedMembership, error: promoteError } = await serviceClient
          .from('barbershop_members')
          .update({ role: 'owner', professional_id: null })
          .eq('user_id', existingUserId)
          .eq('shop_id', shopId)
          .select('user_id')
          .maybeSingle();
        if (promoteError) {
          console.error('Existing account could not be promoted:', promoteError.message);
          return respond(500, { error: 'manager_promotion_failed' });
        }
        if (!promotedMembership) return respond(409, { error: 'account_already_linked' });
        return respond(200, { invited: false, alreadyLinked: false, promoted: true, role });
      }
      if (existingMembership.professional_id === professionalId && existingMembership.role === 'staff') {
        return respond(200, { invited: false, alreadyLinked: true, role });
      }
      return respond(409, { error: 'account_already_linked' });
    }

    if (role === 'owner') {
      const { error: addManagerError } = await serviceClient.from('barbershop_members').insert({
        user_id: existingUserId,
        shop_id: shopId,
        role: 'owner',
        professional_id: null,
      });
      if (addManagerError) {
        console.error('Existing account could not be linked as manager:', addManagerError.message);
        return respond(500, { error: 'manager_link_failed' });
      }
      return respond(200, { invited: false, alreadyLinked: false, role });
    }

    const { error: addError } = await userClient.rpc('add_barbershop_member', {
      p_email: email,
      p_professional_id: professionalId,
    });
    if (addError) {
      console.error('Existing account could not be linked:', addError.message);
      return respond(400, { error: addError.message });
    }
    return respond(200, { invited: false, alreadyLinked: false, role });
  }

  const { data: inviteData, error: inviteError } = await serviceClient.auth.admin.inviteUserByEmail(email, {
    redirectTo,
  });
  if (inviteError || !inviteData.user) {
    console.error('Email invitation failed:', inviteError?.message ?? 'No invited user returned.');
    return respond(400, { error: inviteError?.message ?? 'invite_user_failed' });
  }

  const { error: insertError } = await serviceClient.from('barbershop_members').insert({
    user_id: inviteData.user.id,
    shop_id: shopId,
    role,
    professional_id: role === 'staff' ? professionalId : null,
  });
  if (insertError) {
    const { error: cleanupError } = await serviceClient.auth.admin.deleteUser(inviteData.user.id);
    if (cleanupError) console.error('Could not roll back invited user:', cleanupError.message);
    console.error('Invited account could not be linked:', insertError.message);
    return respond(500, { error: 'invited_user_could_not_be_linked' });
  }

  return respond(200, { invited: true, alreadyLinked: false, role });
});
