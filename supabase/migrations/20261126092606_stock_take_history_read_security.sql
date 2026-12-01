-- Read RPCs need no RLS bypass: manager checks remain inside the functions,
-- and table policies independently enforce the same store boundary.
alter function public.search_manager_stock_take_history(jsonb) security invoker;
alter function public.manager_stock_take_filter_options() security invoker;
create index stock_take_sessions_actor_idx on public.stock_take_sessions(actor_id);
