alter table public.barbershop_members
  add column if not exists professional_id text;

create unique index if not exists barbershop_members_shop_professional_id_key
  on public.barbershop_members (shop_id, professional_id)
  where professional_id is not null;

drop policy if exists "Members can read shared state" on public.barbershop_state;
drop policy if exists "Members can update shared state" on public.barbershop_state;
revoke all on public.barbershop_state from public, anon, authenticated;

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
  v_state jsonb;
  v_revision bigint;
  v_professionals jsonb;
  v_appointments jsonb;
  v_sales jsonb;
  v_debts jsonb;
  v_sales_summary jsonb;
begin
  if auth.uid() is null then
    raise exception 'authentication_required';
  end if;

  select m.role, m.professional_id
  into v_role, v_professional_id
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
      from jsonb_array_elements(coalesce(v_state->'sales', '[]'::jsonb)) as item(value)

      union all

      select
        payment.value->>'date' as sale_date,
        payment.value->>'method' as payment_method,
        0::numeric as sale_total,
        coalesce((payment.value->>'amount')::numeric, 0) as sale_received,
        0::numeric as sale_cost,
        0::bigint as sale_count
      from jsonb_array_elements(coalesce(v_state->'debts', '[]'::jsonb)) as debt(value)
      cross join lateral jsonb_array_elements(coalesce(debt.value->'payments', '[]'::jsonb)) as payment(value)
    ) as parts
    group by parts.sale_date, parts.payment_method
  ) as totals;

  v_state := jsonb_set(v_state, '{pros}', v_professionals, true);
  v_state := jsonb_set(v_state, '{appts}', v_appointments, true);
  v_state := jsonb_set(v_state, '{sales}', v_sales, true);
  v_state := jsonb_set(v_state, '{debts}', v_debts, true);
  v_state := v_state || jsonb_build_object('sharedSalesSummary', v_sales_summary);

  return query select v_state, v_revision;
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
  v_role text;
  v_professional_id text;
  v_current jsonb;
  v_next jsonb;
  v_revision bigint;
  v_new_revision bigint;
  v_own_appointments jsonb;
  v_other_appointments jsonb;
  v_own_sales jsonb;
  v_other_sales jsonb;
  v_own_debts jsonb;
  v_other_debts jsonb;
begin
  if auth.uid() is null then
    raise exception 'authentication_required';
  end if;
  if jsonb_typeof(p_state) is distinct from 'object' then
    raise exception 'invalid_state';
  end if;

  select m.role, m.professional_id
  into v_role, v_professional_id
  from public.barbershop_members m
  where m.shop_id = p_shop_id
    and m.user_id = auth.uid();

  if v_role is null then
    raise exception 'not_a_member';
  end if;

  select s.state, s.revision
  into v_current, v_revision
  from public.barbershop_state s
  where s.shop_id = p_shop_id
  for update;

  if v_current is null then
    raise exception 'barbershop_state_not_found';
  end if;
  if v_revision <> p_expected_revision then
    raise exception 'state_conflict';
  end if;

  if v_role = 'owner' then
    v_next := p_state - 'sharedSalesSummary';
  elsif v_role = 'staff' then
    if v_professional_id is null then
      raise exception 'staff_professional_required';
    end if;
    if jsonb_typeof(p_state->'appts') is distinct from 'array'
      or jsonb_typeof(p_state->'sales') is distinct from 'array'
      or jsonb_typeof(p_state->'debts') is distinct from 'array'
      or jsonb_typeof(p_state->'clients') is distinct from 'array'
      or jsonb_typeof(p_state->'services') is distinct from 'array'
      or jsonb_typeof(p_state->'products') is distinct from 'array'
      or jsonb_typeof(p_state->'expenses') is distinct from 'array' then
      raise exception 'invalid_state';
    end if;
    if jsonb_typeof(p_state->'plans') is distinct from 'array'
      or jsonb_typeof(p_state->'subscriptions') is distinct from 'array' then
      raise exception 'invalid_state';
    end if;
    if coalesce(p_state->'plans', '[]'::jsonb) is distinct from coalesce(v_current->'plans', '[]'::jsonb) then
      raise exception 'staff_plan_management_forbidden';
    end if;
    if exists (
      select 1
      from jsonb_array_elements(coalesce(v_current->'subscriptions', '[]'::jsonb)) as existing(item)
      where not exists (
        select 1
        from jsonb_array_elements(p_state->'subscriptions') as submitted(item)
        where submitted.item = existing.item
      )
    ) then
      raise exception 'staff_subscription_history_mutation_forbidden';
    end if;
    if exists (
      select 1
      from jsonb_array_elements(p_state->'subscriptions') as subscription(item)
      where not exists (
        select 1
        from jsonb_array_elements(coalesce(v_current->'subscriptions', '[]'::jsonb)) as existing(item)
        where existing.item = subscription.item
      )
      and not exists (
        select 1
        from jsonb_array_elements(coalesce(v_current->'plans', '[]'::jsonb)) as plan(item)
        where plan.item->>'id' = subscription.item->>'planId'
          and plan.item->>'active' = 'true'
          and subscription.item->>'status' = 'active'
          and (subscription.item->>'paidThrough')::date =
            ((subscription.item->>'startDate')::date + ((plan.item->>'cycleMonths') || ' months')::interval)::date - 1
          and exists (
            select 1
            from jsonb_array_elements(p_state->'sales') as sale(item)
            where sale.item->>'id' = subscription.item->>'paymentSaleId'
              and sale.item->>'clientId' = subscription.item->>'clientId'
              and sale.item->>'pay' not in ('fiado', 'assinatura')
              and coalesce((sale.item->>'total')::numeric, 0) = coalesce((plan.item->>'price')::numeric, 0)
              and exists (
                select 1
                from jsonb_array_elements(coalesce(sale.item->'items', '[]'::jsonb)) as sale_item(value)
                where sale_item.value->>'t' = 'plan'
                  and sale_item.value->>'id' = plan.item->>'id'
                  and coalesce((sale_item.value->>'price')::numeric, 0) = coalesce((plan.item->>'price')::numeric, 0)
              )
          )
      )
    ) then
      raise exception 'invalid_subscription_purchase';
    end if;
    if exists (
      select 1
      from jsonb_array_elements(p_state->'appts') as item(value)
      where item.value->>'proId' is distinct from v_professional_id
    ) then
      raise exception 'employee_appointment_scope_violation';
    end if;
    if exists (
      select 1
      from jsonb_array_elements(p_state->'sales') as item(value)
      where item.value->>'proId' is distinct from v_professional_id
    ) then
      raise exception 'employee_sale_scope_violation';
    end if;
    if exists (
      select 1
      from jsonb_array_elements(p_state->'debts') as item(value)
      where item.value->>'proId' is distinct from v_professional_id
    ) then
      raise exception 'employee_debt_scope_violation';
    end if;

    select coalesce(jsonb_agg(item.value), '[]'::jsonb)
    into v_own_appointments
    from jsonb_array_elements(p_state->'appts') as item(value);
    select coalesce(jsonb_agg(item.value), '[]'::jsonb)
    into v_other_appointments
    from jsonb_array_elements(coalesce(v_current->'appts', '[]'::jsonb)) as item(value)
    where item.value->>'proId' is distinct from v_professional_id;

    select coalesce(jsonb_agg(item.value), '[]'::jsonb)
    into v_own_sales
    from jsonb_array_elements(p_state->'sales') as item(value);
    select coalesce(jsonb_agg(item.value), '[]'::jsonb)
    into v_other_sales
    from jsonb_array_elements(coalesce(v_current->'sales', '[]'::jsonb)) as item(value)
    where item.value->>'proId' is distinct from v_professional_id;

    select coalesce(jsonb_agg(item.value), '[]'::jsonb)
    into v_own_debts
    from jsonb_array_elements(p_state->'debts') as item(value);
    select coalesce(jsonb_agg(item.value), '[]'::jsonb)
    into v_other_debts
    from jsonb_array_elements(coalesce(v_current->'debts', '[]'::jsonb)) as item(value)
    where item.value->>'proId' is distinct from v_professional_id;

    v_next := v_current;
    v_next := jsonb_set(v_next, '{clients}', p_state->'clients', true);
    v_next := jsonb_set(v_next, '{services}', p_state->'services', true);
    v_next := jsonb_set(v_next, '{products}', p_state->'products', true);
    v_next := jsonb_set(v_next, '{expenses}', p_state->'expenses', true);
    v_next := jsonb_set(v_next, '{plans}', p_state->'plans', true);
    v_next := jsonb_set(v_next, '{subscriptions}', p_state->'subscriptions', true);
    v_next := jsonb_set(v_next, '{appts}', v_other_appointments || v_own_appointments, true);
    v_next := jsonb_set(v_next, '{sales}', v_other_sales || v_own_sales, true);
    v_next := jsonb_set(v_next, '{debts}', v_other_debts || v_own_debts, true);
  else
    raise exception 'invalid_member_role';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(coalesce(v_next->'subscriptions', '[]'::jsonb)) as subscription(item)
    where subscription.item->>'paymentSaleId' is not null
      and not exists (
        select 1
        from jsonb_array_elements(coalesce(v_next->'sales', '[]'::jsonb)) as sale(item)
        where sale.item->>'id' = subscription.item->>'paymentSaleId'
          and sale.item->>'clientId' = subscription.item->>'clientId'
          and sale.item->>'pay' not in ('fiado', 'assinatura')
          and exists (
            select 1
            from jsonb_array_elements(coalesce(sale.item->'items', '[]'::jsonb)) as sale_item(value)
            where sale_item.value->>'t' = 'plan'
              and sale_item.value->>'id' = subscription.item->>'planId'
              and coalesce((sale.item->>'total')::numeric, 0) = coalesce((sale_item.value->>'price')::numeric, 0)
          )
      )
  ) then
    raise exception 'invalid_subscription_purchase';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(coalesce(v_next->'appts', '[]'::jsonb)) as appointment(item)
    where appointment.item->>'subscriptionCreditUsed' = 'true'
      and (
        appointment.item->>'status' is distinct from 'concluido'
        or appointment.item->>'clientId' is null
        or appointment.item->>'subscriptionId' is null
        or appointment.item->>'subscriptionCreditServiceId' is null
        or not exists (
          select 1
          from jsonb_array_elements(coalesce(v_next->'subscriptions', '[]'::jsonb)) as subscription(item)
          join jsonb_array_elements(coalesce(v_next->'plans', '[]'::jsonb)) as plan(item)
            on plan.item->>'id' = subscription.item->>'planId'
          cross join lateral jsonb_array_elements_text(coalesce(plan.item->'serviceIds', '[]'::jsonb)) as covered(service_id)
          where subscription.item->>'id' = appointment.item->>'subscriptionId'
            and subscription.item->>'clientId' = appointment.item->>'clientId'
            and (
              subscription.item->>'status' = 'active'
              or (
                subscription.item->>'status' = 'cancelled'
                and (subscription.item->>'cancelledAt')::date >= (appointment.item->>'date')::date
              )
            )
            and (appointment.item->>'date')::date between
              (subscription.item->>'startDate')::date and (subscription.item->>'paidThrough')::date
            and covered.service_id = appointment.item->>'subscriptionCreditServiceId'
            and exists (
              select 1
              from jsonb_array_elements_text(coalesce(appointment.item->'services', '[]'::jsonb)) as performed(service_id)
              where performed.service_id = appointment.item->>'subscriptionCreditServiceId'
            )
        )
        or not exists (
          select 1
          from jsonb_array_elements(coalesce(v_next->'sales', '[]'::jsonb)) as sale(item)
          where sale.item->>'id' = appointment.item->>'saleId'
            and sale.item->>'apptId' = appointment.item->>'id'
            and sale.item->>'clientId' = appointment.item->>'clientId'
            and sale.item->>'proId' = appointment.item->>'proId'
            and sale.item->>'subscriptionId' = appointment.item->>'subscriptionId'
            and sale.item->>'subscriptionCreditServiceId' = appointment.item->>'subscriptionCreditServiceId'
            and exists (
              select 1
              from jsonb_array_elements(coalesce(sale.item->'items', '[]'::jsonb)) as sale_item(value)
              where sale_item.value->>'t' = 's'
                and sale_item.value->>'id' = appointment.item->>'subscriptionCreditServiceId'
                and coalesce((sale_item.value->>'qty')::numeric, 0) >= 1
            )
        )
      )
  ) then
    raise exception 'invalid_subscription_credit_use';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(coalesce(v_next->'sales', '[]'::jsonb)) as sale(item)
    where sale.item->>'subscriptionCreditServiceId' is not null
      and not exists (
        select 1
        from jsonb_array_elements(coalesce(v_next->'appts', '[]'::jsonb)) as appointment(item)
        where appointment.item->>'id' = sale.item->>'apptId'
          and appointment.item->>'subscriptionCreditUsed' = 'true'
          and appointment.item->>'saleId' = sale.item->>'id'
          and appointment.item->>'subscriptionId' = sale.item->>'subscriptionId'
          and appointment.item->>'subscriptionCreditServiceId' = sale.item->>'subscriptionCreditServiceId'
      )
  ) then
    raise exception 'invalid_subscription_credit_use';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(coalesce(v_next->'subscriptions', '[]'::jsonb)) as subscription(item)
    join jsonb_array_elements(coalesce(v_next->'plans', '[]'::jsonb)) as plan(item)
      on plan.item->>'id' = subscription.item->>'planId'
    join lateral (
      select
        date_trunc('month', (appointment.item->>'date')::date)::date as usage_month,
        count(*) as used_credits
      from jsonb_array_elements(coalesce(v_next->'appts', '[]'::jsonb)) as appointment(item)
      where appointment.item->>'subscriptionId' = subscription.item->>'id'
        and appointment.item->>'subscriptionCreditUsed' = 'true'
        and appointment.item->>'status' = 'concluido'
      group by 1
    ) as usage on true
    where usage.used_credits > case
      when usage.usage_month = date_trunc('month', (subscription.item->>'startDate')::date)::date then
        floor(
          (plan.item->>'creditsPerMonth')::numeric
          * (
            (
              (date_trunc('month', (subscription.item->>'startDate')::date) + interval '1 month - 1 day')::date
              - (subscription.item->>'startDate')::date + 1
            )::numeric
            / (
              (date_trunc('month', (subscription.item->>'startDate')::date) + interval '1 month')::date
              - date_trunc('month', (subscription.item->>'startDate')::date)::date
            )::numeric
          )
        )
      else (plan.item->>'creditsPerMonth')::numeric
    end
  ) then
    raise exception 'subscription_credit_limit';
  end if;

  update public.barbershop_state
  set state = v_next,
      revision = revision + 1,
      updated_at = now()
  where shop_id = p_shop_id
    and revision = p_expected_revision
  returning revision into v_new_revision;

  if v_new_revision is null then
    raise exception 'state_conflict';
  end if;
  return v_new_revision;
end;
$$;

drop function if exists public.add_barbershop_member(text);

create function public.add_barbershop_member(p_email text, p_professional_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_shop_id uuid;
  invited_user_id uuid;
  existing_role text;
  shop_state jsonb;
begin
  select m.shop_id into owner_shop_id
  from public.barbershop_members m
  where m.user_id = auth.uid()
    and m.role = 'owner';

  if owner_shop_id is null then
    raise exception 'owner_required';
  end if;
  if length(trim(coalesce(p_email, ''))) = 0 then
    raise exception 'email_required';
  end if;
  if length(trim(coalesce(p_professional_id, ''))) = 0 then
    raise exception 'professional_required';
  end if;

  select s.state into shop_state
  from public.barbershop_state s
  where s.shop_id = owner_shop_id;

  if not exists (
    select 1
    from jsonb_array_elements(coalesce(shop_state->'pros', '[]'::jsonb)) as professional(item)
    where professional.item->>'id' = p_professional_id
      and professional.item->>'active' = 'true'
  ) then
    raise exception 'professional_not_found';
  end if;

  select u.id into invited_user_id
  from auth.users u
  where lower(u.email) = lower(trim(p_email))
  limit 1;

  if invited_user_id is null then
    raise exception 'account_not_found';
  end if;

  select m.role into existing_role
  from public.barbershop_members m
  where m.user_id = invited_user_id;

  if existing_role = 'owner' then
    raise exception 'cannot_assign_owner';
  end if;
  if existing_role = 'staff' then
    if not exists (
      select 1
      from public.barbershop_members m
      where m.user_id = invited_user_id
        and m.shop_id = owner_shop_id
    ) then
      raise exception 'user_already_in_another_barbershop';
    end if;
    if exists (
      select 1
      from public.barbershop_members m
      where m.shop_id = owner_shop_id
        and m.professional_id = p_professional_id
        and m.user_id <> invited_user_id
    ) then
      raise exception 'professional_already_linked';
    end if;
    update public.barbershop_members
    set professional_id = p_professional_id
    where user_id = invited_user_id
      and shop_id = owner_shop_id;
    return;
  end if;
  if exists (
    select 1 from public.barbershop_members m
    where m.shop_id = owner_shop_id
      and m.professional_id = p_professional_id
  ) then
    raise exception 'professional_already_linked';
  end if;

  insert into public.barbershop_members (user_id, shop_id, role, professional_id)
  values (invited_user_id, owner_shop_id, 'staff', p_professional_id);
end;
$$;

revoke all on function public.get_barbershop_state(uuid) from public, anon;
revoke all on function public.save_barbershop_state(uuid, jsonb, bigint) from public, anon;
revoke all on function public.add_barbershop_member(text, text) from public, anon;
grant execute on function public.get_barbershop_state(uuid) to authenticated;
grant execute on function public.save_barbershop_state(uuid, jsonb, bigint) to authenticated;
grant execute on function public.add_barbershop_member(text, text) to authenticated;
