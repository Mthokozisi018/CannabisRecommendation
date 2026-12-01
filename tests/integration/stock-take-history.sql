-- Run on a migrated test or staging database. All changes roll back.
begin;
do $test$
declare
  v_user uuid; v_store uuid; v_product uuid; v_name text; v_category text; v_package numeric;
  v_location text; v_previous integer; v_request uuid := gen_random_uuid();
  v_first record; v_repeat record; v_loss record; v_gain record; v_report jsonb;
  v_rejected boolean := false; v_other uuid;
begin
  select coalesce(sp.auth_user_id,sp.user_id), l.store_id, l.product_id,
    p.product_name, p.category, p.package_size_grams,
    case when sum(l.bank_quantity)>0 then 'bank' else 'floor' end,
    case when sum(l.bank_quantity)>0 then sum(l.bank_quantity) else sum(l.floor_quantity+l.reserved_quantity) end::integer
  into v_user,v_store,v_product,v_name,v_category,v_package,v_location,v_previous
  from public.stock_lots l join public.staff_profiles sp on sp.store_id=l.store_id
  join public.stores s on s.id=sp.store_id join public.products p on p.id=l.product_id
  where sp.role='manager'
    and coalesce(sp.account_status,case when sp.is_active then 'active' else 'deactivated' end)='active'
    and coalesce(s.store_access_status,case when s.is_active then 'active' else 'restricted' end)='active'
    and (l.bank_quantity>0 or l.floor_quantity>0)
  group by coalesce(sp.auth_user_id,sp.user_id),l.store_id,l.product_id,p.product_name,p.category,p.package_size_grams
  order by l.product_id limit 1;
  if v_product is null then raise exception 'No stock-taking test fixture'; end if;
  perform set_config('request.jwt.claim.sub',v_user::text,true);

  select * into v_first from public.count_stock_location_with_history_atomic(
    v_product,v_location,v_previous,v_previous,'Routine stock taking',null,'Audit fixture',v_request);
  select * into v_repeat from public.count_stock_location_with_history_atomic(
    v_product,v_location,v_previous,v_previous,'Routine stock taking',null,'Audit fixture',v_request);
  if v_first.session_id<>v_repeat.session_id or v_first.difference<>0 then
    raise exception 'Unchanged count or idempotent retry failed';
  end if;
  if (select count(*) from public.stock_take_entries where session_id=v_first.session_id)<>1 then
    raise exception 'Duplicate history entry';
  end if;
  begin
    perform public.count_stock_location_with_history_atomic(
      v_product,v_location,v_previous+1,v_previous,'Routine stock taking','Unexpected',null,v_request);
  exception when others then v_rejected:=true; end;
  if not v_rejected then raise exception 'Changed retry was accepted'; end if;

  select * into v_loss from public.count_stock_location_with_history_atomic(
    v_product,v_location,v_previous-1,v_previous,'Routine stock taking','Physical shortage',null,gen_random_uuid());
  select * into v_gain from public.count_stock_location_with_history_atomic(
    v_product,v_location,v_previous,v_previous-1,'Routine stock taking','Verified recovery',null,gen_random_uuid());
  if v_loss.difference<>-1 or v_gain.difference<>1 then raise exception 'Signed differences are wrong'; end if;
  if (select count(*) from public.stock_take_entries where session_id in
    (v_first.session_id,v_loss.session_id,v_gain.session_id))<>3 then
    raise exception 'Count history missing';
  end if;

  v_report:=public.search_manager_stock_take_history(jsonb_build_object(
    'search',v_name,'category',v_category,'packaging',
    case when v_package is not null then v_package::text when v_category='Flower' then 'loose' else 'none' end,
    'location',v_location,'actorId',v_user::text,'status','accurate',
    'reason','Routine stock taking',
    'startDate',to_char(now() at time zone 'Africa/Johannesburg','YYYY-MM-DD'),
    'endDate',to_char(now() at time zone 'Africa/Johannesburg','YYYY-MM-DD'),
    'sort','oldest','page',1,'pageSize',25));
  if (v_report->'summary'->>'products_counted')::integer<>1 or
    (v_report->'rows'->0->>'session_id')::uuid<>v_first.session_id then
    raise exception 'Combined history filters failed';
  end if;

  select coalesce(sp.auth_user_id,sp.user_id) into v_other from public.staff_profiles sp
    where sp.role='receptionist' and sp.store_id=v_store limit 1;
  if v_other is not null then
    perform set_config('request.jwt.claim.sub',v_other::text,true);
    v_rejected:=false;
    begin perform public.search_manager_stock_take_history('{}'::jsonb);
    exception when others then v_rejected:=true; end;
    if not v_rejected then raise exception 'Receptionist could read stock-taking history'; end if;
  end if;
end $test$;
rollback;
