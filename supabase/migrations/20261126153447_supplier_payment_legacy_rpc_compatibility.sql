-- Keep the previous RPC contract available while the staging application is
-- upgraded. Both versions now use the same atomic ledger and payment checks.
create or replace function public.record_consignment_payment_atomic(
  p_supplier_id uuid,p_amount numeric,p_payment_date date,p_reference text
) returns uuid language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
  if length(btrim(coalesce(p_reference,''))) not between 1 and 120 then
    raise exception 'Invalid payment reference';
  end if;
  return public.record_supplier_payment_v2(p_supplier_id,p_amount,p_payment_date,
    'Other',p_reference,'',gen_random_uuid());
end $$;
revoke all on function public.record_consignment_payment_atomic(uuid,numeric,date,text)
  from public,anon,authenticated;
grant execute on function public.record_consignment_payment_atomic(uuid,numeric,date,text)
  to authenticated;
