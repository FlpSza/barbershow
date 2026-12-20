alter table public.barbershop_members
  add column if not exists permissions jsonb not null default '{
    "agenda": {"view": true, "edit": true},
    "cash": {"view": true, "edit": false},
    "clients": {"view": true, "edit": false},
    "services": {"view": true, "edit": true},
    "team": {"view": true, "edit": false},
    "subscriptions": {"view": true, "edit": false},
    "inventory": {"view": true, "edit": false},
    "finance": {"view": true, "edit": false},
    "self": {"view": true, "edit": true}
  }'::jsonb;

update public.barbershop_members
set permissions = '{
  "agenda": {"view": true, "edit": true},
  "cash": {"view": true, "edit": false},
  "clients": {"view": true, "edit": false},
  "services": {"view": true, "edit": true},
  "team": {"view": true, "edit": false},
  "subscriptions": {"view": true, "edit": false},
  "inventory": {"view": true, "edit": false},
  "finance": {"view": true, "edit": false},
  "self": {"view": true, "edit": true}
}'::jsonb
where permissions = '{}'::jsonb;

create or replace function public.get_barbershop_state(p_shop_id uuid)
returns table(state jsonb, revision bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_professional_id text;
  v_permissions jsonb;
  v_state jsonb;
  v_full_state jsonb;
  v_revision bigint;
  v_professionals jsonb;
  v_appointments jsonb;
  v_sales jsonb;
  v_debts jsonb;
  v_sales_summary jsonb;
  v_finance_summary jsonb;
begin
  if auth.uid() is null then
    raise exception 'authentication_required';
  end if;

  select m.role, m.professional_id, m.permissions
  into v_role, v_professional_id, v_permissions
  from public.barbershop_members m
  where m.shop_id = p_shop_id
    and m.user_id = auth.uid();

  if v_role is null then
    raise exception 'not_a_member';
  end if;

  select s.state, s.revision
  into v_state, v_revision
  from public.barbershop_state s
  where s.shop_id = p_shop_id;

  if v_state is null then
    raise exception 'barbershop_state_not_found';
  end if;
  v_full_state := v_state;

  if v_role = 'owner' then
    return query select v_state, v_revision;
    return;
  end if;
  if v_role <> 'staff' then
    raise exception 'invalid_member_role';
  end if;
  if v_professional_id is null then
    raise exception 'staff_professional_required';
  end if;

  select coalesce(jsonb_agg(item.value), '[]'::jsonb)
  into v_professionals
  from jsonb_array_elements(coalesce(v_state->'pros', '[]'::jsonb)) as item(value)
  where item.value->>'id' = v_professional_id;
  if jsonb_array_length(v_professionals) = 0 then
    raise exception 'staff_professional_not_found';
  end if;

  select coalesce(jsonb_agg(item.value), '[]'::jsonb)
  into v_appointments
  from jsonb_array_elements(coalesce(v_state->'appts', '[]'::jsonb)) as item(value)
  where item.value->>'proId' = v_professional_id;

  select coalesce(jsonb_agg(item.value), '[]'::jsonb)
  into v_sales
  from jsonb_array_elements(coalesce(v_state->'sales', '[]'::jsonb)) as item(value)
  where item.value->>'proId' = v_professional_id;

  select coalesce(jsonb_agg(item.value), '[]'::jsonb)
  into v_debts
  from jsonb_array_elements(coalesce(v_state->'debts', '[]'::jsonb)) as item(value)
  where item.value->>'proId' = v_professional_id;

  v_state := v_state - 'sharedSalesSummary' - 'sharedFinanceSummary';
  v_state := jsonb_set(
    v_state,
    '{pros}',
    case
      when v_permissions->'team'->>'view' = 'true'
        or v_permissions->'agenda'->>'view' = 'true'
        or v_permissions->'self'->>'view' = 'true'
      then v_professionals
      else '[]'::jsonb
    end,
    true
  );
  v_state := jsonb_set(v_state, '{appts}', case when v_permissions->'agenda'->>'view' = 'true' then v_appointments else '[]'::jsonb end, true);
  v_state := jsonb_set(v_state, '{clients}', case when v_permissions->'clients'->>'view' = 'true' then coalesce(v_state->'clients', '[]'::jsonb) else '[]'::jsonb end, true);
  v_state := jsonb_set(v_state, '{services}', case when v_permissions->'services'->>'view' = 'true' then coalesce(v_state->'services', '[]'::jsonb) else '[]'::jsonb end, true);
  v_state := jsonb_set(v_state, '{products}', case when v_permissions->'inventory'->>'view' = 'true' then coalesce(v_state->'products', '[]'::jsonb) else '[]'::jsonb end, true);
  v_state := jsonb_set(v_state, '{expenses}', case
    when v_permissions->'finance'->>'edit' = 'true' then coalesce(v_full_state->'expenses', '[]'::jsonb)
    else '[]'::jsonb end, true);
  v_state := jsonb_set(v_state, '{sales}', case when v_permissions->'cash'->>'view' = 'true' then v_sales else '[]'::jsonb end, true);
  v_state := jsonb_set(v_state, '{debts}', case when v_permissions->'cash'->>'view' = 'true' then v_debts else '[]'::jsonb end, true);
  v_state := jsonb_set(v_state, '{plans}', case when v_permissions->'subscriptions'->>'view' = 'true' then coalesce(v_state->'plans', '[]'::jsonb) else '[]'::jsonb end, true);
  v_state := jsonb_set(v_state, '{subscriptions}', case when v_permissions->'subscriptions'->>'view' = 'true' then coalesce(v_state->'subscriptions', '[]'::jsonb) else '[]'::jsonb end, true);

  if v_permissions->'finance'->>'view' = 'true' then
    select coalesce(
      jsonb_agg(jsonb_build_object(
        'date', totals.sale_date,
        'pay', totals.payment_method,
        'total', totals.sale_total,
        'received', totals.sale_received,
        'cost', totals.sale_cost,
        'count', totals.sale_count
      )),
      '[]'::jsonb
    )
    into v_sales_summary
    from (
      select
        parts.sale_date,
        parts.payment_method,
        sum(parts.sale_total) as sale_total,
        sum(parts.sale_received) as sale_received,
        sum(parts.sale_cost) as sale_cost,
        sum(parts.sale_count) as sale_count
      from (
        select
          item.value->>'date' as sale_date,
          item.value->>'pay' as payment_method,
          coalesce((item.value->>'total')::numeric, 0) as sale_total,
          case
            when item.value->>'pay' = 'fiado' then 0
            else coalesce((item.value->>'paidTotal')::numeric, coalesce((item.value->>'total')::numeric, 0))
          end as sale_received,
          coalesce((
            select sum(coalesce((sale_item.value->>'cost')::numeric, 0))
            from jsonb_array_elements(coalesce(item.value->'items', '[]'::jsonb)) as sale_item(value)
          ), 0) as sale_cost,
          1::bigint as sale_count
        from jsonb_array_elements(coalesce(v_full_state->'sales', '[]'::jsonb)) as item(value)

        union all

        select
          payment.value->>'date' as sale_date,
          payment.value->>'method' as payment_method,
          0::numeric as sale_total,
          coalesce((payment.value->>'amount')::numeric, 0) as sale_received,
          0::numeric as sale_cost,
          0::bigint as sale_count
        from jsonb_array_elements(coalesce(v_full_state->'debts', '[]'::jsonb)) as debt(value)
        cross join lateral jsonb_array_elements(coalesce(debt.value->'payments', '[]'::jsonb)) as payment(value)
      ) as parts
      group by parts.sale_date, parts.payment_method
    ) as totals;
    select coalesce(
      jsonb_agg(jsonb_build_object('date', expense_day.sale_date, 'total', expense_day.expense_total)),
      '[]'::jsonb
    )
    into v_finance_summary
    from (
      select
        item.value->>'date' as sale_date,
        sum(coalesce((item.value->>'val')::numeric, 0)) as expense_total
      from jsonb_array_elements(coalesce(v_full_state->'expenses', '[]'::jsonb)) as item(value)
      group by item.value->>'date'
    ) as expense_day;
    v_state := v_state || jsonb_build_object(
      'sharedSalesSummary', v_sales_summary,
      'sharedFinanceSummary', v_finance_summary
    );
  end if;

  return query select v_state, v_revision;
end;
$$;

create or replace function public.enforce_staff_state_permissions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text;
  v_permissions jsonb;
  v_field text;
  v_module text;
  v_new_array jsonb;
  v_old_array jsonb;
begin
  new.state := new.state - 'sharedSalesSummary' - 'sharedFinanceSummary';

  if exists (
    select 1
    from jsonb_array_elements(coalesce(new.state->'plans', '[]'::jsonb)) as plan(item)
    where case
      when coalesce(plan.item->>'cycleMonths', '') ~ '^[0-9]+$'
        then (plan.item->>'cycleMonths')::integer not between 1 and 12
      else true
    end
  ) then
    raise exception 'invalid_plan_cycle_months';
  end if;

  select m.role, m.permissions
  into v_role, v_permissions
  from public.barbershop_members m
  where m.shop_id = new.shop_id
    and m.user_id = auth.uid();

  if v_role = 'owner' then
    return new;
  end if;
  if v_role <> 'staff' then
    raise exception 'not_a_member';
  end if;
  if new.state->'config' is distinct from old.state->'config'
    or new.state->'pros' is distinct from old.state->'pros' then
    raise exception 'staff_admin_data_mutation_forbidden';
  end if;
  if exists (
    select 1
    from jsonb_array_elements(coalesce(old.state->'appts', '[]'::jsonb)) as existing(value)
    where existing.value->>'proId' = (
      select m.professional_id
      from public.barbershop_members m
      where m.shop_id = new.shop_id and m.user_id = auth.uid()
    )
      and existing.value->>'status' = 'concluido'
      and not exists (
        select 1
        from jsonb_array_elements(coalesce(new.state->'appts', '[]'::jsonb)) as submitted(value)
        where submitted.value = existing.value
      )
  ) or exists (
    select 1
    from jsonb_array_elements(coalesce(new.state->'appts', '[]'::jsonb)) as submitted(value)
    where submitted.value->>'proId' = (
      select m.professional_id
      from public.barbershop_members m
      where m.shop_id = new.shop_id and m.user_id = auth.uid()
    )
      and submitted.value->>'status' = 'concluido'
      and not exists (
        select 1
        from jsonb_array_elements(coalesce(old.state->'appts', '[]'::jsonb)) as existing(value)
        where existing.value = submitted.value
      )
  ) then
    raise exception 'staff_billing_forbidden';
  end if;

  for v_field, v_module in
    select permissions.field, permissions.module
    from (values
      ('appts', 'agenda'),
      ('clients', 'clients'),
      ('services', 'services'),
      ('products', 'inventory'),
      ('expenses', 'finance'),
      ('sales', 'cash'),
      ('debts', 'cash'),
      ('plans', 'subscriptions'),
      ('subscriptions', 'subscriptions')
    ) as permissions(field, module)
  loop
    v_new_array := coalesce(new.state->v_field, '[]'::jsonb);
    v_old_array := coalesce(old.state->v_field, '[]'::jsonb);

    if coalesce(v_permissions->v_module->>'view', 'false') <> 'true' then
      new.state := jsonb_set(new.state, array[v_field], v_old_array, true);
    elsif coalesce(v_permissions->v_module->>'edit', 'false') <> 'true' then
      if not (v_new_array @> v_old_array and v_old_array @> v_new_array) then
        raise exception 'module_edit_permission_required: %', v_module;
      end if;
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists barbershop_state_staff_permissions on public.barbershop_state;
create trigger barbershop_state_staff_permissions
  before update on public.barbershop_state
  for each row execute function public.enforce_staff_state_permissions();

alter function public.save_barbershop_state(uuid, jsonb, bigint)
  rename to save_barbershop_state_legacy;

create function public.save_barbershop_state(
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
  v_role text;
  v_professional_id text;
  v_permissions jsonb;
  v_current jsonb;
  v_safe_state jsonb;
  v_own_appointments jsonb;
  v_own_sales jsonb;
  v_own_debts jsonb;
begin
  if auth.uid() is null then
    raise exception 'authentication_required';
  end if;
  if jsonb_typeof(p_state) is distinct from 'object' then
    raise exception 'invalid_state';
  end if;

  select m.role, m.professional_id, m.permissions
  into v_role, v_professional_id, v_permissions
  from public.barbershop_members m
  where m.shop_id = p_shop_id
    and m.user_id = auth.uid();

  if v_role is null then
    raise exception 'not_a_member';
  end if;

  if v_role = 'owner' then
    return public.save_barbershop_state_legacy(
      p_shop_id,
      p_state - 'sharedSalesSummary' - 'sharedFinanceSummary',
      p_expected_revision
    );
  end if;
  if v_role <> 'staff' then
    raise exception 'invalid_member_role';
  end if;
  if v_professional_id is null then
    raise exception 'staff_professional_required';
  end if;

  select s.state into v_current
  from public.barbershop_state s
  where s.shop_id = p_shop_id;
  if v_current is null then
    raise exception 'barbershop_state_not_found';
  end if;

  select coalesce(jsonb_agg(item.value), '[]'::jsonb)
  into v_own_appointments
  from jsonb_array_elements(coalesce(v_current->'appts', '[]'::jsonb)) as item(value)
  where item.value->>'proId' = v_professional_id;
  select coalesce(jsonb_agg(item.value), '[]'::jsonb)
  into v_own_sales
  from jsonb_array_elements(coalesce(v_current->'sales', '[]'::jsonb)) as item(value)
  where item.value->>'proId' = v_professional_id;
  select coalesce(jsonb_agg(item.value), '[]'::jsonb)
  into v_own_debts
  from jsonb_array_elements(coalesce(v_current->'debts', '[]'::jsonb)) as item(value)
  where item.value->>'proId' = v_professional_id;

  v_safe_state := p_state - 'sharedSalesSummary' - 'sharedFinanceSummary';
  v_safe_state := jsonb_set(v_safe_state, '{appts}', case
    when v_permissions->'agenda'->>'edit' = 'true' then coalesce(p_state->'appts', '[]'::jsonb)
    else v_own_appointments end, true);
  v_safe_state := jsonb_set(v_safe_state, '{sales}', v_own_sales, true);
  v_safe_state := jsonb_set(v_safe_state, '{debts}', v_own_debts, true);
  v_safe_state := jsonb_set(v_safe_state, '{clients}', case
    when v_permissions->'clients'->>'edit' = 'true' then coalesce(p_state->'clients', '[]'::jsonb)
    else coalesce(v_current->'clients', '[]'::jsonb) end, true);
  v_safe_state := jsonb_set(v_safe_state, '{services}', case
    when v_permissions->'services'->>'edit' = 'true' then coalesce(p_state->'services', '[]'::jsonb)
    else coalesce(v_current->'services', '[]'::jsonb) end, true);
  v_safe_state := jsonb_set(v_safe_state, '{products}', case
    when v_permissions->'inventory'->>'edit' = 'true' then coalesce(p_state->'products', '[]'::jsonb)
    else coalesce(v_current->'products', '[]'::jsonb) end, true);
  v_safe_state := jsonb_set(v_safe_state, '{expenses}', case
    when v_permissions->'finance'->>'edit' = 'true' then coalesce(p_state->'expenses', '[]'::jsonb)
    else coalesce(v_current->'expenses', '[]'::jsonb) end, true);
  v_safe_state := jsonb_set(v_safe_state, '{plans}', coalesce(v_current->'plans', '[]'::jsonb), true);
  v_safe_state := jsonb_set(v_safe_state, '{subscriptions}', coalesce(v_current->'subscriptions', '[]'::jsonb), true);

  return public.save_barbershop_state_legacy(p_shop_id, v_safe_state, p_expected_revision);
end;
$$;

create or replace function public.get_barbershop_team(p_shop_id uuid)
returns table(
  user_id uuid,
  email text,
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
  select m.user_id, u.email::text, m.professional_id, m.permissions, m.created_at
  from public.barbershop_members m
  join auth.users u on u.id = m.user_id
  where m.shop_id = p_shop_id
    and m.role = 'staff'
  order by m.created_at, u.email;
end;
$$;

create or replace function public.set_barbershop_member_permissions(
  p_shop_id uuid,
  p_user_id uuid,
  p_permissions jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text;
  v_module jsonb;
  affected_rows integer;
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
  if jsonb_typeof(p_permissions) is distinct from 'object'
    or not (p_permissions ?& array['agenda', 'cash', 'clients', 'services', 'team', 'subscriptions', 'inventory', 'finance', 'self'])
    or (p_permissions - 'agenda' - 'cash' - 'clients' - 'services' - 'team' - 'subscriptions' - 'inventory' - 'finance' - 'self') <> '{}'::jsonb then
    raise exception 'invalid_permissions';
  end if;

  for v_key, v_module in
    select entry.key, entry.value
    from jsonb_each(p_permissions) as entry(key, value)
  loop
    if jsonb_typeof(v_module) is distinct from 'object'
      or jsonb_typeof(v_module->'view') is distinct from 'boolean'
      or jsonb_typeof(v_module->'edit') is distinct from 'boolean'
      or (v_module - 'view' - 'edit') <> '{}'::jsonb then
      raise exception 'invalid_permissions';
    end if;
    if v_module->>'edit' = 'true' and v_module->>'view' <> 'true' then
      raise exception 'edit_requires_view: %', v_key;
    end if;
  end loop;

  if p_permissions->'cash'->>'edit' = 'true'
    or p_permissions->'subscriptions'->>'edit' = 'true'
    or p_permissions->'team'->>'edit' = 'true' then
    raise exception 'manager_action_required';
  end if;
  if p_permissions->'agenda'->>'edit' = 'true'
    and p_permissions->'services'->>'view' <> 'true' then
    raise exception 'agenda_edit_requires_service_catalog';
  end if;
  if p_permissions->'self'->>'view' = 'true'
    and p_permissions->'agenda'->>'view' <> 'true' then
    raise exception 'self_booking_requires_agenda';
  end if;
  if p_permissions->'self'->>'view' = 'true'
    and p_permissions->'services'->>'view' <> 'true' then
    raise exception 'self_booking_requires_service_catalog';
  end if;
  if p_permissions->'self'->>'edit' = 'true'
    and p_permissions->'agenda'->>'edit' <> 'true' then
    raise exception 'self_booking_edit_requires_agenda';
  end if;

  update public.barbershop_members
  set permissions = p_permissions
  where shop_id = p_shop_id
    and user_id = p_user_id
    and role = 'staff';

  get diagnostics affected_rows = row_count;
  if affected_rows <> 1 then
    raise exception 'staff_member_not_found';
  end if;
end;
$$;

create or replace function public.lookup_barbershop_user_by_email(p_shop_id uuid, p_email text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  found_user_id uuid;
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
  if length(trim(coalesce(p_email, ''))) = 0 then
    raise exception 'email_required';
  end if;

  select u.id into found_user_id
  from auth.users u
  where lower(u.email) = lower(trim(p_email))
  limit 1;
  return found_user_id;
end;
$$;

revoke all on function public.get_barbershop_state(uuid) from public, anon;
revoke all on function public.enforce_staff_state_permissions() from public, anon, authenticated;
revoke all on function public.get_barbershop_team(uuid) from public, anon;
revoke all on function public.set_barbershop_member_permissions(uuid, uuid, jsonb) from public, anon;
revoke all on function public.lookup_barbershop_user_by_email(uuid, text) from public, anon;
revoke all on function public.save_barbershop_state_legacy(uuid, jsonb, bigint) from public, anon, authenticated;
revoke all on function public.save_barbershop_state(uuid, jsonb, bigint) from public, anon;

grant execute on function public.get_barbershop_state(uuid) to authenticated;
grant execute on function public.get_barbershop_team(uuid) to authenticated;
grant execute on function public.set_barbershop_member_permissions(uuid, uuid, jsonb) to authenticated;
grant execute on function public.lookup_barbershop_user_by_email(uuid, text) to authenticated;
grant execute on function public.save_barbershop_state(uuid, jsonb, bigint) to authenticated;
