-- Keep receptionist name lookup indexed on staging installations that missed
-- the earlier POS search migration. Existing records and policies are unchanged.
create extension if not exists pg_trgm;

create index if not exists pos_customers_first_name_trgm_idx
  on public.pos_customers using gin (first_name gin_trgm_ops)
  where deleted_at is null;
create index if not exists pos_customers_surname_trgm_idx
  on public.pos_customers using gin (surname gin_trgm_ops)
  where deleted_at is null;
create index if not exists pos_customers_full_name_trgm_idx
  on public.pos_customers using gin (full_name gin_trgm_ops)
  where deleted_at is null;
create index if not exists pos_customers_store_recent_idx
  on public.pos_customers (store_id, updated_at desc)
  where deleted_at is null;
