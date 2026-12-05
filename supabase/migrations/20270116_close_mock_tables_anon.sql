-- 20270116_close_mock_tables_anon.sql — the CHECK_loopholes query still found mock_test_results and mock_test_settings open to the
-- PUBLIC key (a policy for "anon"). Their policy names differed from what 20270110 dropped, so it stayed open. This removes EVERY
-- policy that names anon on every mock_test_* table, whatever it is called, and leaves staff-only access. Safe to run more than once.
-- Everything that reads these tables (Mock Analyzer, Mission Sainik results, OMR, Certificate Maker) is inside the staff portal.
do $$
declare r record; t text;
begin
  for r in select tablename, policyname from pg_policies
           where schemaname = 'public' and tablename like 'mock_test%' and ('anon' = any(roles) or 'public' = any(roles))
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
  end loop;
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'mock_test%'
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_staff', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.qbank_is_staff()) with check (public.qbank_is_staff())', t || '_staff', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- check: should return no rows
select tablename, policyname, roles from pg_policies
where schemaname = 'public' and tablename like 'mock_test%' and ('anon' = any(roles) or 'public' = any(roles));
