-- History keeps the product UUID as a snapshot. A foreign-key SET NULL would
-- conflict with the immutable-history trigger when a product is hard deleted.
alter table public.stock_take_entries drop constraint if exists stock_take_entries_product_id_fkey;
