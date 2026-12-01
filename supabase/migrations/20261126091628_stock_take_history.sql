-- One immutable session and entry are recorded in the same transaction as every count.
create table public.stock_take_sessions (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  request_id uuid not null,
  reference text not null,
  actor_id uuid references auth.users(id) on delete set null,
  actor_name_snapshot text not null,
  reason text,
  notes text,
  completed_at timestamptz not null default now(),
  unique (store_id, request_id),
  unique (store_id, reference)
);
create index stock_take_sessions_store_completed_idx on public.stock_take_sessions(store_id, completed_at desc, id desc);

create table public.stock_take_entries (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.stock_take_sessions(id) on delete restrict,
  store_id uuid not null references public.stores(id) on delete restrict,
  product_id uuid references public.products(id) on delete set null,
  product_name_snapshot text not null,
  product_image_snapshot text,
  category_snapshot text not null,
  package_size_grams_snapshot numeric(12,3),
  unit_snapshot text not null check (unit_snapshot in ('grams','units')),
  location text not null check (location in ('bank','floor')),
  previous_quantity integer not null check (previous_quantity >= 0),
  counted_quantity integer not null check (counted_quantity >= 0),
  difference integer generated always as (counted_quantity - previous_quantity) stored,
  discrepancy_reason text,
  notes text,
  loss_value numeric(14,2),
  completed_at timestamptz not null default now()
);
create index stock_take_entries_store_completed_idx on public.stock_take_entries(store_id, completed_at desc, id desc);
create index stock_take_entries_store_product_idx on public.stock_take_entries(store_id, product_name_snapshot, completed_at desc);
create extension if not exists pg_trgm;
create index stock_take_entries_product_search_idx on public.stock_take_entries using gin (product_name_snapshot gin_trgm_ops);
create index stock_take_entries_store_filters_idx on public.stock_take_entries(store_id, category_snapshot, location, difference, completed_at desc);
create index stock_take_entries_session_idx on public.stock_take_entries(session_id);

alter table public.stock_take_sessions enable row level security;
alter table public.stock_take_entries enable row level security;
revoke all on public.stock_take_sessions, public.stock_take_entries from anon, authenticated;
grant select on public.stock_take_sessions, public.stock_take_entries to authenticated;
grant all on public.stock_take_sessions, public.stock_take_entries to service_role;
create policy stock_take_sessions_manager_read on public.stock_take_sessions for select to authenticated
  using (public.is_greenchoice_manager() and store_id = public.current_staff_store_id());
create policy stock_take_entries_manager_read on public.stock_take_entries for select to authenticated
  using (public.is_greenchoice_manager() and store_id = public.current_staff_store_id());

create function private.prevent_stock_take_history_changes() returns trigger
language plpgsql set search_path = pg_catalog, public as $$
begin
  raise exception 'Completed stock takes are immutable';
end; $$;
create trigger stock_take_sessions_immutable before update or delete on public.stock_take_sessions
  for each row execute function private.prevent_stock_take_history_changes();
create trigger stock_take_entries_immutable before update or delete on public.stock_take_entries
  for each row execute function private.prevent_stock_take_history_changes();

-- Historic audit rows include zero-difference counts that movement tables omit.
-- Preserve only facts actually recorded; purpose, costs and notes remain unknown.
insert into public.stock_take_sessions(id, store_id, request_id, reference, actor_id, actor_name_snapshot, completed_at)
select a.id, a.store_id, a.id, 'ST-LEGACY-' || left(a.id::text, 8), a.user_id,
  coalesce(nullif(btrim(sp.full_name), ''), 'Former staff member'), a.created_at
from public.audit_logs a
left join public.staff_profiles sp on sp.store_id = a.store_id and (sp.auth_user_id = a.user_id or sp.user_id = a.user_id)
where a.action = 'manager_stock_take' and a.result = 'completed' and a.store_id is not null
  and a.record_id is not null and a.details->>'location' in ('bank','floor')
on conflict do nothing;

insert into public.stock_take_entries(session_id, store_id, product_id, product_name_snapshot,
  product_image_snapshot, category_snapshot, package_size_grams_snapshot, unit_snapshot, location,
  previous_quantity, counted_quantity, discrepancy_reason, completed_at)
select s.id, s.store_id, p.id, coalesce(p.product_name, 'Deleted product'), p.image_url,
  coalesce(p.category, 'Unknown'), p.package_size_grams,
  case when p.category = 'Flower' and p.package_size_grams is null then 'grams' else 'units' end,
  a.details->>'location', (a.details->>'previous')::integer, (a.details->>'new')::integer,
  nullif(btrim(a.details->>'reason'), ''), a.created_at
from public.audit_logs a
join public.stock_take_sessions s on s.id = a.id
left join public.products p on p.id = a.record_id and p.store_id = a.store_id
where a.action = 'manager_stock_take' and a.result = 'completed'
  and a.details->>'previous' ~ '^[0-9]+$' and a.details->>'new' ~ '^[0-9]+$';

-- The old RPC cannot be used for new counts because it does not create history.
revoke all on function public.count_stock_location_atomic(uuid,text,integer,integer,text) from public,anon,authenticated;

create function public.count_stock_location_with_history_atomic(
  p_product_id uuid, p_location text, p_count integer, p_expected integer,
  p_reason text, p_discrepancy_reason text, p_notes text, p_request_id uuid
)
returns table(previous_quantity integer, new_quantity integer, difference integer, session_id uuid)
language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_store uuid := public.current_staff_store_id(); v_user uuid := auth.uid();
  v_stock record; v_product record; v_lot record; v_left integer; v_take integer;
  v_loss numeric(14,2) := 0; v_unknown_cost boolean := false; v_actor text; v_session uuid;
begin
  if v_user is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  if p_request_id is null or p_location not in ('bank','floor') or p_count not between 0 and 1000000
    or p_expected < 0 or length(btrim(coalesce(p_reason,''))) not between 3 and 500
    or length(coalesce(p_notes,'')) > 2000 or length(coalesce(p_discrepancy_reason,'')) > 1000 then
    raise exception 'Invalid physical count';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_store::text || p_request_id::text, 0));
  select s.id into v_session from public.stock_take_sessions s
    where s.store_id = v_store and s.request_id = p_request_id;
  if found then
    select e.previous_quantity, e.counted_quantity, e.difference, s.id
      into previous_quantity, new_quantity, difference, session_id
      from public.stock_take_entries e join public.stock_take_sessions s on s.id = e.session_id
      where s.id = v_session and e.product_id = p_product_id and e.location = p_location;
    if not found then raise exception 'Request identifier already used for another count'; end if;
    if new_quantity <> p_count or previous_quantity <> p_expected then
      raise exception 'Request identifier already used for another count';
    end if;
    return next; return;
  end if;

  select * into v_stock from public.inventory_stock where store_id = v_store and product_id = p_product_id for update;
  if v_stock.id is null then raise exception 'Product unavailable'; end if;
  select p.product_name, p.image_url, p.category, p.package_size_grams into v_product
    from public.products p where p.id = p_product_id and p.store_id = v_store and p.deleted_at is null;
  if not found then raise exception 'Product unavailable'; end if;
  select coalesce(sum(case when p_location = 'bank' then bank_quantity else floor_quantity + reserved_quantity end), 0)::integer
    into previous_quantity from public.stock_lots where store_id = v_store and product_id = p_product_id;
  if previous_quantity <> p_expected then raise exception 'Stock changed; review the count again'; end if;
  new_quantity := p_count; difference := p_count - previous_quantity;
  if difference <> 0 and length(btrim(coalesce(p_discrepancy_reason,''))) < 5 then
    raise exception 'Explain the stock discrepancy';
  end if;
  if difference < 0 then
    v_left := -difference;
    for v_lot in select * from public.stock_lots where store_id = v_store and product_id = p_product_id
      and case when p_location = 'bank' then bank_quantity else floor_quantity end > 0
      order by received_at, id for update
    loop
      v_take := least(v_left, case when p_location = 'bank' then v_lot.bank_quantity else v_lot.floor_quantity end);
      if v_lot.unit_cost is null then v_unknown_cost := true;
      else v_loss := v_loss + v_take * v_lot.unit_cost; end if;
      update public.stock_lots set bank_quantity = bank_quantity - case when p_location = 'bank' then v_take else 0 end,
        floor_quantity = floor_quantity - case when p_location = 'floor' then v_take else 0 end where id = v_lot.id;
      insert into public.stock_location_events(store_id,product_id,lot_id,kind,location,quantity_changed,
        previous_quantity,new_quantity,reason,actor_id) values(v_store,p_product_id,v_lot.id,'count_loss',p_location,-v_take,
        case when p_location = 'bank' then v_lot.bank_quantity else v_lot.floor_quantity end,
        case when p_location = 'bank' then v_lot.bank_quantity else v_lot.floor_quantity end - v_take,
        left(p_discrepancy_reason,500),v_user);
      v_left := v_left - v_take; exit when v_left = 0;
    end loop;
    if v_left <> 0 then raise exception 'Stock changed during count'; end if;
  elsif difference > 0 then
    insert into public.stock_lots(store_id,product_id,acquisition_type,bank_quantity,floor_quantity)
    values(v_store,p_product_id,'adjustment',case when p_location = 'bank' then difference else 0 end,
      case when p_location = 'floor' then difference else 0 end) returning id into v_lot;
    insert into public.stock_location_events(store_id,product_id,lot_id,kind,location,quantity_changed,
      previous_quantity,new_quantity,reason,actor_id) values(v_store,p_product_id,v_lot.id,'count_gain',p_location,
      difference,previous_quantity,new_quantity,left(p_discrepancy_reason,500),v_user);
  end if;
  if difference <> 0 then
    update public.inventory_stock set current_quantity = current_quantity + difference, last_updated_by = v_user where id = v_stock.id;
    insert into public.inventory_movements(store_id,product_id,movement_type,quantity_changed,
      previous_quantity,new_quantity,reason,created_by) values(v_store,p_product_id,'correction',difference,
      v_stock.current_quantity,v_stock.current_quantity + difference,
      'stock_take:' || left(p_discrepancy_reason,220),v_user);
  end if;

  select coalesce(nullif(btrim(sp.full_name), ''), 'Former staff member') into v_actor
    from public.staff_profiles sp where sp.store_id = v_store
      and (sp.auth_user_id = v_user or sp.user_id = v_user) limit 1;
  v_session := gen_random_uuid();
  insert into public.stock_take_sessions(id,store_id,request_id,reference,actor_id,actor_name_snapshot,reason,notes)
  values(v_session,v_store,p_request_id,'ST-' || to_char(now() at time zone 'Africa/Johannesburg','YYYYMMDD') || '-' || left(v_session::text,8),
    v_user,coalesce(v_actor,'Former staff member'),btrim(p_reason),nullif(btrim(p_notes),''));
  insert into public.stock_take_entries(session_id,store_id,product_id,product_name_snapshot,product_image_snapshot,
    category_snapshot,package_size_grams_snapshot,unit_snapshot,location,previous_quantity,counted_quantity,
    discrepancy_reason,notes,loss_value)
  values(v_session,v_store,p_product_id,v_product.product_name,v_product.image_url,v_product.category,
    v_product.package_size_grams,case when v_product.category = 'Flower' and v_product.package_size_grams is null then 'grams' else 'units' end,
    p_location,previous_quantity,new_quantity,nullif(btrim(p_discrepancy_reason),''),nullif(btrim(p_notes),''),
    case when difference < 0 and not v_unknown_cost then v_loss else null end);
  insert into public.audit_logs(user_id,action,table_name,record_id,store_id,result,details)
  values(v_user,'manager_stock_take','stock_take_sessions',v_session,v_store,'completed',
    jsonb_build_object('productId',p_product_id,'location',p_location,'previous',previous_quantity,
      'new',new_quantity,'difference',difference,'reason',p_reason,'discrepancyReason',p_discrepancy_reason));
  session_id := v_session;
  return next;
end; $$;
revoke all on function public.count_stock_location_with_history_atomic(uuid,text,integer,integer,text,text,text,uuid)
  from public,anon,authenticated;
grant execute on function public.count_stock_location_with_history_atomic(uuid,text,integer,integer,text,text,text,uuid)
  to authenticated;

create function public.search_manager_stock_take_history(p_filters jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_store uuid := public.current_staff_store_id(); v_result jsonb;
  v_page integer := greatest(1, least(100000, coalesce((p_filters->>'page')::integer, 1)));
  v_size integer := case when p_filters->>'pageSize' in ('25','50','100') then (p_filters->>'pageSize')::integer else 25 end;
  v_start timestamptz; v_end timestamptz;
begin
  if auth.uid() is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  if p_filters->>'startDate' ~ '^\d{4}-\d{2}-\d{2}$' then
    v_start := (p_filters->>'startDate')::date::timestamp at time zone 'Africa/Johannesburg';
  end if;
  if p_filters->>'endDate' ~ '^\d{4}-\d{2}-\d{2}$' then
    v_end := ((p_filters->>'endDate')::date + 1)::timestamp at time zone 'Africa/Johannesburg';
  end if;
  with filtered as (
    select e.id, e.session_id, e.product_id, e.product_name_snapshot, e.product_image_snapshot,
      e.category_snapshot, e.package_size_grams_snapshot, e.unit_snapshot, e.location,
      e.previous_quantity, e.counted_quantity, e.difference, e.discrepancy_reason,
      e.notes, e.loss_value, e.completed_at, s.reference, s.actor_id, s.actor_name_snapshot,
      s.reason as session_reason, s.notes as session_notes
    from public.stock_take_entries e join public.stock_take_sessions s on s.id = e.session_id
    where e.store_id = v_store and s.store_id = v_store
      and (nullif(p_filters->>'search','') is null or e.product_name_snapshot ilike '%' || p_filters->>'search' || '%')
      and (v_start is null or e.completed_at >= v_start)
      and (v_end is null or e.completed_at < v_end)
      and (nullif(p_filters->>'category','') is null or e.category_snapshot = p_filters->>'category')
      and (nullif(p_filters->>'location','') is null or e.location = p_filters->>'location')
      and (nullif(p_filters->>'actorId','') is null or s.actor_id::text = p_filters->>'actorId')
      and (nullif(p_filters->>'reason','') is null or s.reason = p_filters->>'reason')
      and (nullif(p_filters->>'packaging','') is null
        or (p_filters->>'packaging' = 'loose' and e.category_snapshot = 'Flower' and e.package_size_grams_snapshot is null)
        or (p_filters->>'packaging' = 'none' and e.category_snapshot <> 'Flower' and e.package_size_grams_snapshot is null)
        or (case when p_filters->>'packaging' ~ '^[0-9]+(\.[0-9]+)?$'
          then e.package_size_grams_snapshot = (p_filters->>'packaging')::numeric else false end))
      and (nullif(p_filters->>'status','') is null
        or (p_filters->>'status' = 'loss' and e.difference < 0)
        or (p_filters->>'status' = 'gain' and e.difference > 0)
        or (p_filters->>'status' = 'accurate' and e.difference = 0))
  ), totals as (
    select count(*)::integer as products_counted,
      count(distinct session_id)::integer as total_stock_takes,
      count(*) filter (where difference < 0)::integer as stock_losses,
      count(*) filter (where difference > 0)::integer as stock_gains,
      count(*) filter (where difference = 0)::integer as accurate_counts,
      coalesce(sum(loss_value),0)::numeric(14,2) as inventory_loss_value,
      count(*) filter (where difference < 0 and loss_value is null)::integer as unknown_cost_losses,
      max(completed_at) as last_stock_take
    from filtered
  ), page_rows as (
    select * from filtered
    order by case when p_filters->>'sort' = 'oldest' then completed_at end asc,
      case when p_filters->>'sort' = 'oldest' then id end asc,
      completed_at desc, id desc
    limit v_size offset (v_page - 1) * v_size
  )
  select jsonb_build_object('summary',(select to_jsonb(t) from totals t),
    'rows',coalesce((select jsonb_agg(to_jsonb(r)) from page_rows r),'[]'::jsonb),
    'page',v_page,'pageSize',v_size) into v_result;
  return v_result;
end; $$;
revoke all on function public.search_manager_stock_take_history(jsonb) from public,anon,authenticated;
grant execute on function public.search_manager_stock_take_history(jsonb) to authenticated;

create function public.manager_stock_take_filter_options()
returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare v_store uuid := public.current_staff_store_id();
begin
  if auth.uid() is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  return jsonb_build_object(
    'categories', (select coalesce(jsonb_agg(category_snapshot order by category_snapshot),'[]'::jsonb)
      from (select distinct category_snapshot from public.stock_take_entries where store_id = v_store) c),
    'packaging', (select coalesce(jsonb_agg(package_size_grams_snapshot order by package_size_grams_snapshot),'[]'::jsonb)
      from (select distinct package_size_grams_snapshot from public.stock_take_entries
        where store_id = v_store and package_size_grams_snapshot is not null) p),
    'actors', (select coalesce(jsonb_agg(jsonb_build_object('id',actor_id,'name',actor_name_snapshot)
      order by actor_name_snapshot),'[]'::jsonb) from
      (select distinct actor_id,actor_name_snapshot from public.stock_take_sessions where store_id = v_store) a),
    'reasons', (select coalesce(jsonb_agg(reason order by reason),'[]'::jsonb) from
      (select distinct reason from public.stock_take_sessions where store_id = v_store and reason is not null) r)
  );
end; $$;
revoke all on function public.manager_stock_take_filter_options() from public,anon,authenticated;
grant execute on function public.manager_stock_take_filter_options() to authenticated;
