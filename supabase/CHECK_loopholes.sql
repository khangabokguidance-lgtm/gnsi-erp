-- CHECK_loopholes.sql — read-only. Run in the Supabase SQL editor; every row should say OK.
-- 1. Tables still open to the public key (anyone with the website's key, not logged in)
select 'public access' as check, t.tbl as item, case when count(p.policyname) = 0 then 'OK' else 'OPEN — run 20270116' end as result
from (values ('mock_test_results'), ('mission_sainik_marks'), ('mission_sainik_tasks'), ('mission_sainik_syllabus'), ('mock_test_settings')) t(tbl)
left join pg_policies p on p.schemaname = 'public' and p.tablename = t.tbl and ('anon' = any(p.roles) or 'public' = any(p.roles))
group by t.tbl
union all
-- 2. Buckets that list their files publicly
select 'public bucket', id, case when public then 'PUBLIC — check 20270111' else 'OK' end from storage.buckets where id in ('gnsi', 'omr-sheets', 'teacher-materials')
union all
-- 3. Admin check keeps the delegates (Johnson, Sumanta)
select 'admin rule', 'qbank_is_admin', case when pg_get_functiondef('public.qbank_is_admin()'::regprocedure) like '%mission_sainik_delegates%' then 'OK' else 'BROKEN — run 20270113' end
union all
-- 4. OMR answer keys out of the staff-readable folders
select 'omr keys', 'omr_test_folders.key_text', case when to_regclass('public.omr_test_keys') is null then 'run 20270115' when exists (select 1 from public.omr_test_folders where coalesce(key_text, '') <> '') then 'keys still in folders — run 20270115' else 'OK' end
union all
-- 5. Backup tables private (no policies = no app access)
select 'backup private', c.relname, case when c.relrowsecurity then 'OK' else 'OPEN — enable RLS' end
from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
where c.relname in ('students_combined_backup', 'mock_results_class_backup', 'mock_results_dup_backup');
