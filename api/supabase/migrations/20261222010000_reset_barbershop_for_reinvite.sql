create or replace function public.reset_barbershop_for_reinvite(p_shop_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state jsonb;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.barbershop_members m
    where m.shop_id = p_shop_id
      and m.user_id = auth.uid()
      and m.role = 'owner'
  ) then
    raise exception 'owner_required';
  end if;

  select s.state into v_state
  from public.barbershop_state s
  where s.shop_id = p_shop_id
  for update;

  if v_state is null or jsonb_typeof(v_state->'config') is distinct from 'object' then
    raise exception 'barbershop_state_invalid';
  end if;

  delete from public.barbershop_members
  where shop_id = p_shop_id
    and role = 'staff';

  update public.barbershop_state
  set state = jsonb_build_object(
    'meta', jsonb_build_object('demo', false),
    'config', v_state->'config',
    'pros', '[]'::jsonb,
    'services', '[]'::jsonb,
    'products', '[]'::jsonb,
    'clients', '[]'::jsonb,
    'sales', '[]'::jsonb,
    'expenses', '[]'::jsonb,
    'appts', '[]'::jsonb,
    'plans', '[]'::jsonb,
    'subscriptions', '[]'::jsonb,
    'debts', '[]'::jsonb
  ),
  revision = revision + 1,
  updated_at = now()
  where shop_id = p_shop_id;
end;
$$;

revoke all on function public.reset_barbershop_for_reinvite(uuid) from public, anon;
grant execute on function public.reset_barbershop_for_reinvite(uuid) to authenticated;
