-- Keep historic supplier-wide payments intact. New payments can be restricted
-- to the sale allocations explicitly selected by the manager.
alter table public.supplier_consignment_payments
  add column allocation_scope text not null default 'supplier'
    check (allocation_scope in ('supplier','selected')),
  add column target_allocation_ids uuid[] not null default '{}'::uuid[];
alter table public.supplier_consignment_payments
  add constraint supplier_payment_selected_targets_check
    check (allocation_scope <> 'selected' or cardinality(target_allocation_ids)>0);
alter table public.supplier_consignment_payments
  drop constraint supplier_consignment_payments_payment_method_check;
alter table public.supplier_consignment_payments
  add constraint supplier_consignment_payments_payment_method_check
    check (payment_method in ('Cash','EFT','Bank transfer','Card','Other'));

-- Refunds and reversals keep their existing negative allocation entries. A
-- selected payment may only be re-applied to the allocations it targeted.
create or replace function private.rebalance_supplier_consignment(p_store uuid,p_supplier uuid)
returns void language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_liability record; v_application record; v_payment record;
  v_net numeric(14,2); v_applied numeric(14,2); v_excess numeric(14,2);
  v_remaining numeric(14,2); v_take numeric(14,2);
begin
  for v_payment in
    select p.id,coalesce(sum(r.amount),0) reversed,
      coalesce((select sum(pa.amount) from public.supplier_payment_allocations pa where pa.payment_id=p.id),0) applied
    from public.supplier_consignment_payments p
    left join public.supplier_consignment_payments r on r.reverses_payment_id=p.id and r.entry_kind='reversal'
    where p.store_id=p_store and p.supplier_id=p_supplier and p.entry_kind='payment'
    group by p.id,p.amount
    having p.amount-coalesce(sum(r.amount),0)
      < coalesce((select sum(pa.amount) from public.supplier_payment_allocations pa where pa.payment_id=p.id),0)
  loop
    select p.amount-v_payment.reversed into v_net from public.supplier_consignment_payments p where p.id=v_payment.id;
    v_excess:=v_payment.applied-v_net;
    for v_application in
      select stock_allocation_id,coalesce(sum(amount),0) applied
      from public.supplier_payment_allocations where payment_id=v_payment.id
      group by stock_allocation_id having sum(amount)>0
      order by stock_allocation_id desc
    loop
      v_take:=least(v_excess,v_application.applied);
      insert into public.supplier_payment_allocations(store_id,supplier_id,payment_id,stock_allocation_id,amount,reason)
      values(p_store,p_supplier,v_payment.id,v_application.stock_allocation_id,-v_take,'payment_reversal');
      v_excess:=v_excess-v_take;
      exit when v_excess=0;
    end loop;
  end loop;
  for v_liability in
    select a.id,a.quantity*a.supplier_unit_cost as gross
    from public.stock_allocations a join public.stock_lots l on l.id=a.lot_id
    where a.store_id=p_store and l.supplier_id=p_supplier
      and l.acquisition_type='consignment' and a.status='sold'
    order by a.created_at,a.id
  loop
    select greatest(0,v_liability.gross+coalesce(sum(amount),0)) into v_net
      from public.supplier_liability_adjustments where stock_allocation_id=v_liability.id;
    select coalesce(sum(amount),0) into v_applied from public.supplier_payment_allocations
      where stock_allocation_id=v_liability.id;
    v_excess:=greatest(0,v_applied-v_net);
    if v_excess>0 then
      for v_application in
        select payment_id,coalesce(sum(amount),0) applied from public.supplier_payment_allocations
        where stock_allocation_id=v_liability.id group by payment_id having sum(amount)>0
        order by payment_id desc
      loop
        v_take:=least(v_excess,v_application.applied);
        insert into public.supplier_payment_allocations(store_id,supplier_id,payment_id,stock_allocation_id,amount,reason)
        values(p_store,p_supplier,v_application.payment_id,v_liability.id,-v_take,'refund_reallocation');
        v_excess:=v_excess-v_take;
        exit when v_excess=0;
      end loop;
    end if;
  end loop;
  for v_payment in
    select p.id,p.allocation_scope,p.target_allocation_ids,
      p.amount-coalesce((select sum(r.amount) from public.supplier_consignment_payments r
        where r.reverses_payment_id=p.id and r.entry_kind='reversal'),0) amount,
      coalesce(sum(pa.amount),0) applied
    from public.supplier_consignment_payments p
    left join public.supplier_payment_allocations pa on pa.payment_id=p.id
    where p.store_id=p_store and p.supplier_id=p_supplier and p.entry_kind='payment'
    group by p.id order by min(p.created_at),p.id
  loop
    v_remaining:=v_payment.amount-v_payment.applied;
    if v_remaining<=0 then continue; end if;
    for v_liability in
      select a.id,a.quantity*a.supplier_unit_cost
        +coalesce((select sum(amount) from public.supplier_liability_adjustments j
          where j.stock_allocation_id=a.id),0)
        -coalesce((select sum(amount) from public.supplier_payment_allocations pa
          where pa.stock_allocation_id=a.id),0) as due
      from public.stock_allocations a join public.stock_lots l on l.id=a.lot_id
      where a.store_id=p_store and l.supplier_id=p_supplier
        and l.acquisition_type='consignment' and a.status='sold'
        and (v_payment.allocation_scope='supplier' or a.id=any(v_payment.target_allocation_ids))
      order by a.created_at,a.id
    loop
      if v_liability.due<=0 then continue; end if;
      v_take:=least(v_remaining,v_liability.due);
      insert into public.supplier_payment_allocations(store_id,supplier_id,payment_id,stock_allocation_id,amount,reason)
      values(p_store,p_supplier,v_payment.id,v_liability.id,v_take,'payment');
      v_remaining:=v_remaining-v_take;
      exit when v_remaining=0;
    end loop;
  end loop;
end $$;

create function public.record_supplier_payment_for_sales(
  p_supplier_id uuid,p_allocation_ids uuid[],p_amount numeric,p_payment_date date,
  p_method text,p_reference text,p_notes text,p_request_id uuid
) returns uuid language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_store uuid:=public.current_staff_store_id(); v_user uuid:=auth.uid();
  v_ids uuid[]; v_count integer; v_selected_due numeric(14,2); v_due numeric(14,2);
  v_paid numeric(14,2); v_applied numeric(14,2); v_existing record; v_id uuid;
begin
  if v_user is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  select array_agg(distinct x order by x) into v_ids from unnest(p_allocation_ids) x;
  if p_supplier_id is null or p_request_id is null or coalesce(cardinality(v_ids),0) not between 1 and 10000
    or p_amount is null or p_amount<=0 or p_amount<>round(p_amount,2)
    or p_payment_date is null or p_payment_date>current_date
    or p_method not in ('Cash','EFT','Card','Other')
    or length(coalesce(p_reference,''))>120 or length(coalesce(p_notes,''))>2000 then
    raise exception 'Invalid supplier payment';
  end if;
  perform 1 from public.suppliers where id=p_supplier_id and store_id=v_store for update;
  if not found then raise exception 'Supplier unavailable'; end if;
  select id,amount,payment_date,payment_method,external_reference,notes,
    allocation_scope,target_allocation_ids into v_existing
    from public.supplier_consignment_payments
    where store_id=v_store and supplier_id=p_supplier_id and request_id=p_request_id;
  if found then
    if v_existing.amount<>p_amount or v_existing.payment_date<>p_payment_date
      or v_existing.payment_method<>p_method
      or v_existing.external_reference is distinct from nullif(btrim(p_reference),'')
      or v_existing.notes is distinct from nullif(btrim(p_notes),'')
      or v_existing.allocation_scope<>'selected' or v_existing.target_allocation_ids<>v_ids then
      raise exception 'Payment request identifier was already used';
    end if;
    return v_existing.id;
  end if;
  perform private.rebalance_supplier_consignment(v_store,p_supplier_id);
  select count(*),coalesce(sum(greatest(0,a.quantity*a.supplier_unit_cost
    +coalesce(j.amount,0)-coalesce(pa.amount,0))),0)::numeric(14,2)
    into v_count,v_selected_due
  from public.stock_allocations a join public.stock_lots l on l.id=a.lot_id
  left join lateral (select sum(amount) amount from public.supplier_liability_adjustments
    where stock_allocation_id=a.id) j on true
  left join lateral (select sum(amount) amount from public.supplier_payment_allocations
    where stock_allocation_id=a.id) pa on true
  where a.id=any(v_ids) and a.store_id=v_store and l.store_id=v_store
    and l.supplier_id=p_supplier_id and l.acquisition_type='consignment' and a.status='sold';
  if v_count<>cardinality(v_ids) then raise exception 'Selected sale unavailable for supplier'; end if;
  if p_amount>v_selected_due then raise exception 'Payment exceeds selected sales balance'; end if;
  select coalesce(sum(a.quantity*a.supplier_unit_cost
    +coalesce((select sum(j.amount) from public.supplier_liability_adjustments j
      where j.stock_allocation_id=a.id),0)),0)::numeric(14,2)
    into v_due from public.stock_allocations a join public.stock_lots l on l.id=a.lot_id
    where a.store_id=v_store and l.supplier_id=p_supplier_id
      and l.acquisition_type='consignment' and a.status='sold';
  select coalesce(sum(case when entry_kind='payment' then amount else -amount end),0)::numeric(14,2)
    into v_paid from public.supplier_consignment_payments
    where store_id=v_store and supplier_id=p_supplier_id;
  if p_amount>v_due-v_paid then raise exception 'Payment exceeds outstanding consignment balance'; end if;
  insert into public.supplier_consignment_payments(store_id,supplier_id,amount,payment_date,reference,
    external_reference,payment_method,notes,request_id,remaining_balance,actor_id,
    allocation_scope,target_allocation_ids)
  values(v_store,p_supplier_id,p_amount,p_payment_date,
    coalesce(nullif(btrim(p_reference),''),'AUTO-'||p_request_id::text),
    nullif(btrim(p_reference),''),p_method,nullif(btrim(p_notes),''),p_request_id,
    v_due-v_paid-p_amount,v_user,'selected',v_ids) returning id into v_id;
  perform private.rebalance_supplier_consignment(v_store,p_supplier_id);
  select coalesce(sum(amount),0) into v_applied from public.supplier_payment_allocations
    where payment_id=v_id;
  if v_applied<>p_amount then raise exception 'Payment allocation incomplete'; end if;
  insert into public.audit_logs(user_id,action,table_name,record_id,store_id,result,details)
  values(v_user,'manager_recorded_consignment_payment','supplier_consignment_payments',v_id,v_store,
    'completed',jsonb_build_object('supplierId',p_supplier_id,'amount',p_amount,'method',p_method,
      'allocationIds',v_ids,'reference',p_reference,'requestId',p_request_id));
  return v_id;
end $$;
revoke all on function public.record_supplier_payment_for_sales(uuid,uuid[],numeric,date,text,text,text,uuid)
  from public,anon,authenticated;
grant execute on function public.record_supplier_payment_for_sales(uuid,uuid[],numeric,date,text,text,text,uuid)
  to authenticated;

-- One scoped read serves payment-history rows and the details of a paid sale.
-- Negative allocation entries remain visible through each payment's original
-- sale association, even after a refund or reversal.
create function public.manager_supplier_payment_links(
  p_supplier_id uuid,p_payment_ids uuid[] default null,p_allocation_id uuid default null
) returns jsonb language plpgsql stable security invoker set search_path=pg_catalog,public as $$
declare v_store uuid:=public.current_staff_store_id(); v_result jsonb;
begin
  if auth.uid() is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  if not exists(select 1 from public.suppliers where id=p_supplier_id and store_id=v_store) then
    raise exception 'Supplier unavailable';
  end if;
  if (p_payment_ids is null and p_allocation_id is null)
    or coalesce(cardinality(p_payment_ids),0)>100 then
    raise exception 'Invalid payment lookup';
  end if;
  if p_allocation_id is not null and not exists(
    select 1 from public.stock_allocations a join public.stock_lots l on l.id=a.lot_id
    where a.id=p_allocation_id and a.store_id=v_store and l.store_id=v_store
      and l.supplier_id=p_supplier_id and l.acquisition_type='consignment'
  ) then raise exception 'Sale unavailable for supplier'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id',p.id,'payment_date',p.payment_date,'created_at',p.created_at,
    'amount',p.amount,'method',p.payment_method,'reference',p.external_reference,
    'notes',p.notes,'remaining_balance',p.remaining_balance,
    'entry_kind',p.entry_kind,'reverses_payment_id',p.reverses_payment_id,
    'recorded_by',coalesce(nullif(btrim(sp.full_name),''),'Manager'),
    'sales',coalesce(linked.sales,'[]'::jsonb)
  ) order by p.created_at desc,p.id desc),'[]'::jsonb) into v_result
  from public.supplier_consignment_payments p
  left join public.staff_profiles sp on (sp.auth_user_id=p.actor_id or sp.user_id=p.actor_id)
    and sp.store_id=v_store
  left join lateral (
    select jsonb_agg(jsonb_build_object(
      'allocation_id',q.allocation_id,'sale_id',q.sale_id,'sold_at',q.sold_at,
      'product_name',q.product_name,'image_url',q.image_url,'category',q.category,
      'package_size_grams',q.package_size_grams,'quantity',q.quantity,'unit',q.unit,
      'supplier_unit_cost',q.supplier_unit_cost,'selling_price',q.selling_price,
      'net_liability',q.net_liability,'allocated_payment',q.allocated_payment,
      'payment_amount',q.payment_amount,'payment_status',q.payment_status
    ) order by q.sold_at,q.allocation_id) sales from (
      select a.id allocation_id,s.id sale_id,s.created_at sold_at,
        si.product_name_snapshot product_name,coalesce(si.image_snapshot,pr.image_url) image_url,
        si.category_snapshot category,pr.package_size_grams,a.quantity,
        case when si.category_snapshot='Flower' and pr.package_size_grams is null then 'grams'
          when si.category_snapshot='Flower' then 'packages' else 'units' end unit,
        a.supplier_unit_cost,si.unit_price selling_price,
        (a.quantity*a.supplier_unit_cost+coalesce(j.amount,0))::numeric(14,2) net_liability,
        coalesce(total_paid.amount,0)::numeric(14,2) allocated_payment,
        coalesce(sum(pa.amount),0)::numeric(14,2) payment_amount,
        case when a.quantity*a.supplier_unit_cost+coalesce(j.amount,0)<=0 then 'Not Applicable'
          when coalesce(total_paid.amount,0)>=a.quantity*a.supplier_unit_cost+coalesce(j.amount,0) then 'Paid'
          when coalesce(total_paid.amount,0)>0 then 'Partially Paid' else 'Unpaid' end payment_status
      from public.supplier_payment_allocations pa
      join public.stock_allocations a on a.id=pa.stock_allocation_id and a.store_id=v_store
      join public.stock_lots l on l.id=a.lot_id and l.store_id=v_store
        and l.supplier_id=p_supplier_id and l.acquisition_type='consignment'
      join public.pos_sale_items si on si.id=a.sale_item_id
      join public.pos_sales s on s.id=si.sale_id and s.store_id=v_store
      join public.products pr on pr.id=a.product_id
      left join lateral (select sum(amount) amount from public.supplier_liability_adjustments
        where stock_allocation_id=a.id) j on true
      left join lateral (select sum(amount) amount from public.supplier_payment_allocations
        where stock_allocation_id=a.id) total_paid on true
      where pa.payment_id=coalesce(p.reverses_payment_id,p.id)
      group by a.id,s.id,si.id,pr.id,j.amount,total_paid.amount
    ) q
  ) linked on true
  where p.store_id=v_store and p.supplier_id=p_supplier_id
    and (p.id=any(p_payment_ids) or (p_allocation_id is not null and exists(
      select 1 from public.supplier_payment_allocations pa
      where pa.payment_id=coalesce(p.reverses_payment_id,p.id)
        and pa.stock_allocation_id=p_allocation_id))) ;
  return v_result;
end $$;
revoke all on function public.manager_supplier_payment_links(uuid,uuid[],uuid)
  from public,anon,authenticated;
grant execute on function public.manager_supplier_payment_links(uuid,uuid[],uuid)
  to authenticated;
