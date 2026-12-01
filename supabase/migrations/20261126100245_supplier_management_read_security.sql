-- These read functions retain their manager checks and store predicates, while
-- applying each joined table's RLS policy as the calling manager.
alter function public.manager_supplier_directory(text,text,text,integer,integer) security invoker;
alter function public.manager_supplier_overview(uuid) security invoker;
alter function public.manager_supplier_tab(uuid,text,jsonb) security invoker;
alter function public.manager_supplier_filter_options(uuid) security invoker;
alter function public.manager_supplier_statement_totals(uuid,date,date) security invoker;
alter function public.manager_supplier_supply_type(uuid) security invoker;
