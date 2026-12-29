-- Vendor bills: vendors.id is uuid, but accounts_vendor_bills.vendor_id was created
-- as bigint (20261031), so no bill could be saved. Change the column to uuid.
-- Stops without changing anything if bills already exist. Safe to run more than once.
begin;

do $$
begin
  if (select data_type from information_schema.columns
      where table_schema = 'public' and table_name = 'accounts_vendor_bills' and column_name = 'vendor_id') = 'uuid' then
    return;
  end if;
  if exists (select 1 from public.accounts_vendor_bills) then
    raise exception 'accounts_vendor_bills has rows: map their vendor_id values by hand first.';
  end if;

  drop view if exists public.accounts_vendor_bill_balances;
  alter table public.accounts_vendor_bills alter column vendor_id type uuid using null;

  -- same definition as 20261031
  create view public.accounts_vendor_bill_balances with (security_invoker = true) as
  select b.*, coalesce(p.paid, 0) as paid, b.amount - coalesce(p.paid, 0) as balance
  from public.accounts_vendor_bills b
  left join (
    select bill_id, sum(amount) as paid from public.accounts
    where bill_id is not null and coalesce(is_soft_deleted, false) = false
      and coalesce(status, 'Confirmed') = 'Confirmed'
    group by bill_id
  ) p on p.bill_id = b.id;
end $$;

commit;
notify pgrst, 'reload schema';
