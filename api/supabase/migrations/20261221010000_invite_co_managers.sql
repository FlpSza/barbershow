drop function public.get_barbershop_team(uuid);

create function public.get_barbershop_team(p_shop_id uuid)
returns table(
  user_id uuid,
  email text,
  role text,
  professional_id text,
  permissions jsonb,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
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

  return query
  select m.user_id, u.email::text, m.role, m.professional_id, m.permissions, m.created_at
  from public.barbershop_members m
  join auth.users u on u.id = m.user_id
  where m.shop_id = p_shop_id
    and m.user_id <> auth.uid()
  order by m.created_at, u.email;
end;
$$;

revoke all on function public.get_barbershop_team(uuid) from public, anon;
grant execute on function public.get_barbershop_team(uuid) to authenticated;
