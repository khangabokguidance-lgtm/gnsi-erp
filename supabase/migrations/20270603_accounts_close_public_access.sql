-- Close public access to the accounts data. Applied to the live database.
-- After it runs, only logins linked in staff_auth_links (is_staff()) and the
-- server's service key can reach these tables. Safe to run more than once.
begin;

-- 1. public read rules
drop policy if exists gnsi_ro_temp_public_all on public.accounts;
drop policy if exists gnsi_ro_temp_public_all on public.audit_log;
drop policy if exists gnsi_ro_temp_public_all on public.account_budgets;
drop policy if exists export_select          on public.export_log;
drop policy if exists gnsi_public_insert     on public.export_log;
drop policy if exists fraud_select           on public.fraud_alerts;

-- 2. rules that trust the role a user writes into their own profile
--    (staff keep full access through gnsi_staff_all)
drop policy if exists accounts_admin_all    on public.accounts;
drop policy if exists export_log_admin_only on public.export_log;

-- 3. view that reads accounts with its owner's rights, skipping the rules above
alter view public.confirmed_accounts set (security_invoker = true);
revoke all on public.confirmed_accounts from anon;

-- 4. voucher back-fill must not be callable without a login
revoke execute on function public.backfill_voucher_numbers() from anon;

commit;
