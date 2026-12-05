-- CHECK_security_audit.sql — READ-ONLY health check of database security. Changes nothing.
-- Run in Supabase → SQL editor and send back the results. Each block answers one question.

-- 1. Tables with row-level security OFF. With RLS off, the website's public key (built into the site's JavaScript) can read
--    AND change every row, unless its privileges were revoked by hand (block 2 shows that).
select c.relname as table_without_rls
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
order by 1;

-- 2. What the public (anon) role may do on each table, logged out.
select table_name, string_agg(privilege_type, ', ' order by privilege_type) as anon_can
from information_schema.role_table_grants
where grantee = 'anon' and table_schema = 'public'
group by table_name
order by 1;

-- 3. Policies that let anyone (anon / public) in with no condition.
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
  and ('anon' = any(roles) or 'public' = any(roles))
  and coalesce(qual, 'true') = 'true'
  and permissive = 'PERMISSIVE'
order by tablename, policyname;

-- 4. Sensitive columns the public key can read (passwords, hashes, salaries, phone numbers, bank details, Aadhaar).
select table_name, column_name
from information_schema.column_privileges
where grantee = 'anon' and table_schema = 'public' and privilege_type = 'SELECT'
  and column_name ~* '(password|passwd|hash|salt|secret|token|salary|aadhaar|aadhar|account_no|ifsc|phone|mobile)'
order by 1, 2;

-- 5. SECURITY DEFINER functions the public key can call (they run with full rights: each must check who is calling).
select p.proname as function_name, pg_get_function_identity_arguments(p.oid) as args
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef
  and has_function_privilege('anon', p.oid, 'EXECUTE')
order by 1;

-- 6. Storage buckets that are public (files readable by anyone with the link).
select id as bucket, public from storage.buckets order by public desc, id;
