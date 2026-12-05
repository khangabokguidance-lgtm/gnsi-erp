-- 20270110_mission_sainik_close_public_access.sql
-- Mission Sainik / Mock Test tables were open to the PUBLIC key ("to anon … using (true) with check (true)"): anyone who
-- copied the key out of the website's JavaScript could read, change or delete marks, results, tasks, the syllabus plan and
-- study groups without logging in. This closes them to logged-in GNSI staff only (public.qbank_is_staff(), the same check
-- the question bank and settings already use), and limits Mission Sainik questions to staff as well (before: any login).
--
-- Run in the Supabase SQL editor. Requires public.qbank_is_staff() (20260925_qbank_rls.sql). Safe to run more than once.
-- Nothing public (website, Parents Portal, fee lookup) reads these tables; every screen that does is inside the staff portal.

do $$
declare
  t text;
  tables text[] := array[
    'mission_sainik_marks', 'mission_sainik_materials', 'mission_sainik_syllabus', 'mission_sainik_tasks',
    'mock_test_results', 'mock_test_fixes', 'mock_test_settings', 'mock_test_study_groups', 'mock_test_group_mentors',
    'mock_test_class_languages', 'mock_test_removed_students', 'mock_test_custom_groups', 'mock_test_study_schedule'
  ];
begin
  foreach t in array tables loop
    if to_regclass('public.' || t) is null then
      raise notice 'skipped %, table not found', t;
      continue;
    end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_all', t);      -- the old "everyone, even logged out" policy
    execute format('drop policy if exists %I on public.%I', t || '_staff', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.qbank_is_staff()) with check (public.qbank_is_staff())', t || '_staff', t);
    execute format('revoke all on public.%I from anon', t);
  end loop;
end $$;

-- Mission Sainik questions: staff only (was: any logged-in account). The admin-only delete rule stays as it is.
drop policy if exists mission_sainik_questions_all on public.mission_sainik_questions;
drop policy if exists mission_sainik_questions_staff on public.mission_sainik_questions;
create policy mission_sainik_questions_staff on public.mission_sainik_questions
  for all to authenticated using (public.qbank_is_staff()) with check (public.qbank_is_staff());
revoke all on public.mission_sainik_questions from anon;

-- Check afterwards: this should list no Mission Sainik / mock_test policy that names anon.
-- select tablename, policyname, roles from pg_policies
--  where schemaname = 'public' and (tablename like 'mission_sainik%' or tablename like 'mock_test%') and 'anon' = any(roles);
