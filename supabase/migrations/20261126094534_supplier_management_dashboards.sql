-- Keep the existing receipt lots and sale allocations as the source of supplier
-- provenance. Adjustments and payment applications are append-only records.
create table public.supplier_liability_adjustments (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  stock_allocation_id uuid not null references public.stock_allocations(id) on delete restrict,
  sale_id uuid not null references public.pos_sales(id) on delete restrict,
  sale_amendment_version integer not null,
  amount numeric(14,2) not null check (amount <> 0),
  reason text not null,
  created_at timestamptz not null default now(),
  unique(stock_allocation_id,sale_amendment_version)
);
create index supplier_liability_adjustments_supplier_idx
  on public.supplier_liability_adjustments(store_id,supplier_id,stock_allocation_id);

alter table public.supplier_consignment_payments
  add column payment_method text not null default 'Other'
    check (payment_method in ('Cash','EFT','Bank transfer','Other')),
  add column external_reference text,
  add column notes text,
  add column request_id uuid,
  add column remaining_balance numeric(14,2),
  add column entry_kind text not null default 'payment' check (entry_kind in ('payment','reversal')),
  add column reverses_payment_id uuid references public.supplier_consignment_payments(id) on delete restrict;
update public.supplier_consignment_payments set external_reference=reference where external_reference is null;
create unique index supplier_consignment_payments_request_idx
  on public.supplier_consignment_payments(store_id,supplier_id,request_id) where request_id is not null;
create index supplier_consignment_payments_supplier_date_idx
  on public.supplier_consignment_payments(store_id,supplier_id,payment_date desc,id);

create table public.supplier_payment_allocations (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete restrict,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  payment_id uuid not null references public.supplier_consignment_payments(id) on delete restrict,
  stock_allocation_id uuid not null references public.stock_allocations(id) on delete restrict,
  amount numeric(14,2) not null check (amount <> 0),
  reason text not null check (reason in ('payment','refund_reallocation','payment_reversal')),
  created_at timestamptz not null default now()
);
create index supplier_payment_allocations_liability_idx
  on public.supplier_payment_allocations(store_id,supplier_id,stock_allocation_id);
create index supplier_payment_allocations_payment_idx
  on public.supplier_payment_allocations(payment_id);

alter table public.supplier_liability_adjustments enable row level security;
alter table public.supplier_payment_allocations enable row level security;
revoke all on public.supplier_liability_adjustments,public.supplier_payment_allocations from public,anon,authenticated;
grant select on public.supplier_liability_adjustments,public.supplier_payment_allocations to authenticated;
grant all on public.supplier_liability_adjustments,public.supplier_payment_allocations to service_role;
create policy supplier_liability_adjustments_manager_read on public.supplier_liability_adjustments
  for select to authenticated using (public.is_greenchoice_manager() and store_id=public.current_staff_store_id());
create policy supplier_payment_allocations_manager_read on public.supplier_payment_allocations
  for select to authenticated using (public.is_greenchoice_manager() and store_id=public.current_staff_store_id());

create function private.prevent_supplier_financial_mutation() returns trigger
language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  raise exception 'Supplier financial history is immutable';
end $$;
create trigger immutable_supplier_payments before update or delete on public.supplier_consignment_payments
  for each row execute function private.prevent_supplier_financial_mutation();
create trigger immutable_supplier_payment_allocations before update or delete on public.supplier_payment_allocations
  for each row execute function private.prevent_supplier_financial_mutation();
create trigger immutable_supplier_liability_adjustments before update or delete on public.supplier_liability_adjustments
  for each row execute function private.prevent_supplier_financial_mutation();

-- Rebalance recorded payments oldest first after refunds, new liabilities or
-- reversals. Negative application rows preserve the previous audit trail.
create function private.rebalance_supplier_consignment(p_store uuid,p_supplier uuid)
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
    v_excess:=v_payment.applied-v_payment.reversed;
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
    select p.id,p.amount-coalesce((select sum(r.amount) from public.supplier_consignment_payments r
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
revoke all on function private.rebalance_supplier_consignment(uuid,uuid) from public,anon,authenticated;

create function private.apply_supplier_credit_to_new_sale() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_supplier uuid; v_unapplied numeric(14,2);
begin
  if new.status<>'sold' or (tg_op='UPDATE' and old.status='sold') then return new; end if;
  select supplier_id into v_supplier from public.stock_lots
    where id=new.lot_id and store_id=new.store_id and acquisition_type='consignment';
  if v_supplier is null then return new; end if;
  select coalesce(sum(p.amount),0)
    -coalesce((select sum(pa.amount) from public.supplier_payment_allocations pa
      where pa.store_id=new.store_id and pa.supplier_id=v_supplier),0)
    -coalesce((select sum(r.amount) from public.supplier_consignment_payments r
      where r.store_id=new.store_id and r.supplier_id=v_supplier and r.entry_kind='reversal'),0)
  into v_unapplied from public.supplier_consignment_payments p
    where p.store_id=new.store_id and p.supplier_id=v_supplier and p.entry_kind='payment';
  if v_unapplied>0 then
    perform 1 from public.suppliers where id=v_supplier and store_id=new.store_id for update;
    perform private.rebalance_supplier_consignment(new.store_id,v_supplier);
  end if;
  return new;
end $$;
create trigger apply_supplier_credit_to_new_sale after insert or update of status on public.stock_allocations
  for each row execute function private.apply_supplier_credit_to_new_sale();

-- The existing refund is sale-level. Allocate the refunded retail fraction
-- across each sale allocation's historical supplier cost, to the nearest cent.
create function private.record_supplier_refund_adjustments() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_row record; v_old numeric(14,2); v_new numeric(14,2);
begin
  if new.refunded_amount is not distinct from old.refunded_amount then return new; end if;
  if new.total<=0 then return new; end if;
  for v_row in
    select a.id,a.quantity*a.supplier_unit_cost as gross,l.supplier_id
    from public.stock_allocations a join public.stock_lots l on l.id=a.lot_id
    join public.pos_sale_items si on si.id=a.sale_item_id
    where si.sale_id=new.id and a.status='sold' and a.store_id=new.store_id
      and l.acquisition_type='consignment'
    order by l.supplier_id,a.id
  loop
    perform 1 from public.suppliers where id=v_row.supplier_id and store_id=new.store_id for update;
    v_old:=round(v_row.gross*(1-old.refunded_amount/old.total),2);
    v_new:=round(v_row.gross*(1-new.refunded_amount/new.total),2);
    if v_new<>v_old then
      insert into public.supplier_liability_adjustments(store_id,supplier_id,stock_allocation_id,
        sale_id,sale_amendment_version,amount,reason)
      values(new.store_id,v_row.supplier_id,v_row.id,new.id,new.amendment_version,v_new-v_old,'Sale refund');
      perform private.rebalance_supplier_consignment(new.store_id,v_row.supplier_id);
    end if;
  end loop;
  return new;
end $$;
create trigger record_supplier_refund_adjustments after update of refunded_amount on public.pos_sales
  for each row execute function private.record_supplier_refund_adjustments();

-- Existing refunded sales are adjusted once; no supplier is inferred for old
-- sales without lot allocations.
insert into public.supplier_liability_adjustments(store_id,supplier_id,stock_allocation_id,
  sale_id,sale_amendment_version,amount,reason)
select a.store_id,l.supplier_id,a.id,s.id,s.amendment_version,
  -round(a.quantity*a.supplier_unit_cost*s.refunded_amount/nullif(s.total,0),2),'Historical sale refund'
from public.stock_allocations a join public.stock_lots l on l.id=a.lot_id
join public.pos_sale_items si on si.id=a.sale_item_id
join public.pos_sales s on s.id=si.sale_id
where a.status='sold' and l.acquisition_type='consignment'
  and s.refunded_amount>0 and s.total>0
  and round(a.quantity*a.supplier_unit_cost*s.refunded_amount/s.total,2)>0;

-- Allocate any payments recorded before this migration without altering them.
do $$ declare v_supplier record; begin
  for v_supplier in select distinct store_id,supplier_id from public.supplier_consignment_payments loop
    perform private.rebalance_supplier_consignment(v_supplier.store_id,v_supplier.supplier_id);
  end loop;
end $$;

create function public.record_supplier_payment_v2(
  p_supplier_id uuid,p_amount numeric,p_payment_date date,p_method text,
  p_reference text,p_notes text,p_request_id uuid
) returns uuid language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_store uuid:=public.current_staff_store_id(); v_user uuid:=auth.uid();
  v_due numeric(14,2); v_paid numeric(14,2); v_existing record; v_id uuid;
begin
  if v_user is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  if p_supplier_id is null or p_request_id is null or p_amount is null or p_amount<=0
    or p_amount<>round(p_amount,2) or p_payment_date is null or p_payment_date>current_date
    or p_method not in ('Cash','EFT','Bank transfer','Other')
    or length(coalesce(p_reference,''))>120 or length(coalesce(p_notes,''))>2000 then
    raise exception 'Invalid supplier payment';
  end if;
  perform 1 from public.suppliers where id=p_supplier_id and store_id=v_store for update;
  if not found then raise exception 'Supplier unavailable'; end if;
  select id,amount,payment_date,payment_method,external_reference,notes into v_existing
    from public.supplier_consignment_payments
    where store_id=v_store and supplier_id=p_supplier_id and request_id=p_request_id;
  if found then
    if v_existing.amount<>p_amount or v_existing.payment_date<>p_payment_date
      or v_existing.payment_method<>p_method or v_existing.external_reference is distinct from nullif(btrim(p_reference),'')
      or v_existing.notes is distinct from nullif(btrim(p_notes),'') then
      raise exception 'Payment request identifier was already used';
    end if;
    return v_existing.id;
  end if;
  select coalesce(sum(a.quantity*a.supplier_unit_cost
    +coalesce((select sum(j.amount) from public.supplier_liability_adjustments j
      where j.stock_allocation_id=a.id),0)),0)
    into v_due from public.stock_allocations a join public.stock_lots l on l.id=a.lot_id
    where a.store_id=v_store and l.supplier_id=p_supplier_id
      and l.acquisition_type='consignment' and a.status='sold';
  select coalesce(sum(case when entry_kind='payment' then amount else -amount end),0)
    into v_paid from public.supplier_consignment_payments
    where store_id=v_store and supplier_id=p_supplier_id;
  if p_amount>v_due-v_paid then raise exception 'Payment exceeds outstanding consignment balance'; end if;
  insert into public.supplier_consignment_payments(store_id,supplier_id,amount,payment_date,reference,
    external_reference,payment_method,notes,request_id,remaining_balance,actor_id)
  values(v_store,p_supplier_id,p_amount,p_payment_date,
    coalesce(nullif(btrim(p_reference),''),'AUTO-'||p_request_id::text),
    nullif(btrim(p_reference),''),p_method,nullif(btrim(p_notes),''),p_request_id,
    v_due-v_paid-p_amount,v_user) returning id into v_id;
  perform private.rebalance_supplier_consignment(v_store,p_supplier_id);
  insert into public.audit_logs(user_id,action,table_name,record_id,store_id,result,details)
  values(v_user,'manager_recorded_consignment_payment','supplier_consignment_payments',v_id,v_store,
    'completed',jsonb_build_object('supplierId',p_supplier_id,'amount',p_amount,'method',p_method,
      'reference',p_reference,'requestId',p_request_id));
  return v_id;
end $$;
revoke all on function public.record_supplier_payment_v2(uuid,numeric,date,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.record_supplier_payment_v2(uuid,numeric,date,text,text,text,uuid) to authenticated;
revoke execute on function public.record_consignment_payment_atomic(uuid,numeric,date,text) from public,anon,authenticated;

create function public.reverse_supplier_payment_atomic(p_payment_id uuid,p_reason text,p_request_id uuid)
returns uuid language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_store uuid:=public.current_staff_store_id(); v_user uuid:=auth.uid();
  v_payment record; v_id uuid;
begin
  if v_user is null or v_store is null or not public.is_greenchoice_manager() then
    raise exception 'Manager access denied';
  end if;
  if p_payment_id is null or p_request_id is null or length(btrim(coalesce(p_reason,''))) not between 5 and 500 then
    raise exception 'Invalid payment reversal';
  end if;
  select * into v_payment from public.supplier_consignment_payments
    where id=p_payment_id and store_id=v_store and entry_kind='payment';
  if not found then raise exception 'Payment unavailable'; end if;
  perform 1 from public.suppliers where id=v_payment.supplier_id and store_id=v_store for update;
  select id into v_id from public.supplier_consignment_payments
    where reverses_payment_id=p_payment_id and entry_kind='reversal';
  if found then return v_id; end if;
  insert into public.supplier_consignment_payments(store_id,supplier_id,amount,payment_date,reference,
    external_reference,payment_method,notes,request_id,entry_kind,reverses_payment_id,actor_id)
  values(v_store,v_payment.supplier_id,v_payment.amount,current_date,'REV-'||p_request_id::text,
    null,v_payment.payment_method,btrim(p_reason),p_request_id,'reversal',p_payment_id,v_user)
  returning id into v_id;
  perform private.rebalance_supplier_consignment(v_store,v_payment.supplier_id);
  insert into public.audit_logs(user_id,action,table_name,record_id,store_id,result,details)
  values(v_user,'manager_reversed_supplier_payment','supplier_consignment_payments',v_id,v_store,'completed',
    jsonb_build_object('paymentId',p_payment_id,'reason',p_reason,'requestId',p_request_id));
  return v_id;
end $$;
revoke all on function public.reverse_supplier_payment_atomic(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.reverse_supplier_payment_atomic(uuid,text,uuid) to authenticated;
