create table if not exists public.barbershops (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now()
);

create table if not exists public.barbershop_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  shop_id uuid not null references public.barbershops(id) on delete cascade,
  role text not null check (role in ('owner', 'staff')),
  created_at timestamptz not null default now(),
  unique (shop_id, user_id)
);

create table if not exists public.barbershop_state (
  shop_id uuid primary key references public.barbershops(id) on delete cascade,
  state jsonb not null check (jsonb_typeof(state) = 'object'),
  revision bigint not null default 0 check (revision >= 0),
  updated_at timestamptz not null default now()
);

create or replace function public.is_shop_member(p_shop_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.barbershop_members m
    where m.shop_id = p_shop_id
      and m.user_id = auth.uid()
  );
$$;

revoke all on function public.is_shop_member(uuid) from public, anon;
grant execute on function public.is_shop_member(uuid) to authenticated;

alter table public.barbershops enable row level security;
alter table public.barbershop_members enable row level security;
alter table public.barbershop_state enable row level security;

drop policy if exists "Members can read their barbershop" on public.barbershops;
create policy "Members can read their barbershop"
  on public.barbershops for select to authenticated
  using (public.is_shop_member(id));

drop policy if exists "Users can read their own membership" on public.barbershop_members;
create policy "Users can read their own membership"
  on public.barbershop_members for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "Members can read shared state" on public.barbershop_state;
create policy "Members can read shared state"
  on public.barbershop_state for select to authenticated
  using (public.is_shop_member(shop_id));

drop policy if exists "Members can update shared state" on public.barbershop_state;
create policy "Members can update shared state"
  on public.barbershop_state for update to authenticated
  using (public.is_shop_member(shop_id))
  with check (public.is_shop_member(shop_id));

create or replace function public.create_barbershop(
  p_name text,
  p_initial_state jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_shop_id uuid;
begin
  if auth.uid() is null then
    raise exception 'authentication_required';
  end if;
  if exists (
    select 1 from public.barbershop_members
    where user_id = auth.uid()
  ) then
    raise exception 'already_a_member';
  end if;
  if length(trim(coalesce(p_name, ''))) not between 1 and 120 then
    raise exception 'invalid_barbershop_name';
  end if;
  if jsonb_typeof(p_initial_state) is distinct from 'object' then
    raise exception 'invalid_initial_state';
  end if;

  insert into public.barbershops (name) values (trim(p_name))
  returning id into new_shop_id;

  insert into public.barbershop_members (user_id, shop_id, role)
  values (auth.uid(), new_shop_id, 'owner');

  insert into public.barbershop_state (shop_id, state)
  values (new_shop_id, p_initial_state);

  return new_shop_id;
end;
$$;

create or replace function public.save_barbershop_state(
  p_shop_id uuid,
  p_state jsonb,
  p_expected_revision bigint
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_revision bigint;
begin
  if auth.uid() is null or not public.is_shop_member(p_shop_id) then
    raise exception 'not_a_member';
  end if;
  if jsonb_typeof(p_state) is distinct from 'object' then
    raise exception 'invalid_state';
  end if;

  update public.barbershop_state
  set state = p_state,
      revision = revision + 1,
      updated_at = now()
  where shop_id = p_shop_id
    and revision = p_expected_revision
  returning revision into new_revision;

  if new_revision is null then
    raise exception 'state_conflict';
  end if;
  return new_revision;
end;
$$;

create or replace function public.add_barbershop_member(p_email text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_shop_id uuid;
  invited_user_id uuid;
begin
  select shop_id into owner_shop_id
  from public.barbershop_members
  where user_id = auth.uid()
    and role = 'owner';

  if owner_shop_id is null then
    raise exception 'owner_required';
  end if;
  if length(trim(coalesce(p_email, ''))) = 0 then
    raise exception 'email_required';
  end if;

  select id into invited_user_id
  from auth.users
  where lower(email) = lower(trim(p_email))
  limit 1;

  if invited_user_id is null then
    raise exception 'account_not_found';
  end if;
  if exists (
    select 1 from public.barbershop_members
    where user_id = invited_user_id
      and shop_id = owner_shop_id
  ) then
    return;
  end if;
  if exists (
    select 1 from public.barbershop_members
    where user_id = invited_user_id
  ) then
    raise exception 'user_already_in_another_barbershop';
  end if;

  insert into public.barbershop_members (user_id, shop_id, role)
  values (invited_user_id, owner_shop_id, 'staff');
end;
$$;

revoke all on function public.create_barbershop(text, jsonb) from public, anon;
revoke all on function public.save_barbershop_state(uuid, jsonb, bigint) from public, anon;
revoke all on function public.add_barbershop_member(text) from public, anon;
grant execute on function public.create_barbershop(text, jsonb) to authenticated;
grant execute on function public.save_barbershop_state(uuid, jsonb, bigint) to authenticated;
grant execute on function public.add_barbershop_member(text) to authenticated;

grant select on public.barbershops, public.barbershop_members, public.barbershop_state to authenticated;
grant update on public.barbershop_state to authenticated;
