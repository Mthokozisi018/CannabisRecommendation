-- A voided transaction has no supplier liability. The existing refund ledger
-- continues to hold the original sale cost and each subsequent adjustment.
drop trigger record_supplier_refund_adjustments on public.pos_sales;
create or replace function private.record_supplier_refund_adjustments() returns trigger
language plpgsql security definer set search_path=pg_catalog,public,private as $$
declare v_row record; v_old numeric(14,2); v_new numeric(14,2); v_version integer;
begin
  if new.refunded_amount is not distinct from old.refunded_amount
    and new.status is not distinct from old.status then return new; end if;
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
    v_old:=case when old.status='voided' then 0
      else round(v_row.gross*(1-old.refunded_amount/nullif(old.total,0)),2) end;
    v_new:=case when new.status='voided' then 0
      else round(v_row.gross*(1-new.refunded_amount/new.total),2) end;
    if v_new<>v_old then
      v_version:=new.amendment_version+case when new.status='voided' then 100000000
        when old.status='voided' then 200000000 else 0 end;
      insert into public.supplier_liability_adjustments(store_id,supplier_id,stock_allocation_id,
        sale_id,sale_amendment_version,amount,reason)
      values(new.store_id,v_row.supplier_id,v_row.id,new.id,v_version,v_new-v_old,
        case when new.status='voided' then 'Sale voided'
          when old.status='voided' then 'Sale reactivated' else 'Sale refund' end);
      perform private.rebalance_supplier_consignment(new.store_id,v_row.supplier_id);
    end if;
  end loop;
  return new;
end $$;
create trigger record_supplier_refund_adjustments after update of refunded_amount,status on public.pos_sales
  for each row execute function private.record_supplier_refund_adjustments();

-- Preserve the existing allocation provenance; voided sales receive a
-- compensating entry only when an unpaid liability remains.
insert into public.supplier_liability_adjustments(store_id,supplier_id,stock_allocation_id,
  sale_id,sale_amendment_version,amount,reason)
select a.store_id,l.supplier_id,a.id,s.id,s.amendment_version+100000000,
  -(a.quantity*a.supplier_unit_cost+coalesce(j.total,0)),'Historical sale voided'
from public.stock_allocations a join public.stock_lots l on l.id=a.lot_id
join public.pos_sale_items si on si.id=a.sale_item_id
join public.pos_sales s on s.id=si.sale_id
left join lateral (select sum(amount) total from public.supplier_liability_adjustments
  where stock_allocation_id=a.id) j on true
where a.status='sold' and l.acquisition_type='consignment' and s.status='voided'
  and a.quantity*a.supplier_unit_cost+coalesce(j.total,0)>0
  and not exists(select 1 from public.supplier_liability_adjustments existing
    where existing.stock_allocation_id=a.id and existing.reason='Historical sale voided');

do $$ declare v_supplier record; begin
  for v_supplier in select distinct store_id,supplier_id
    from public.supplier_liability_adjustments where reason='Historical sale voided'
  loop
    perform private.rebalance_supplier_consignment(v_supplier.store_id,v_supplier.supplier_id);
  end loop;
end $$;
