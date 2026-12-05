-- 20270113_restore_admin_delegates.sql — gives Computer Staffs and the Mission Sainik delegates (Johnson, Sumanta) their admin rights back.
-- 20270109_institute_question_bank.sql redefined public.qbank_is_admin() as Admin / Administrator / Co-Admin only, which dropped
-- them: their saves then failed with "new row violates row-level security policy for table mission_sainik_settings".
-- This puts back the rule from 20261225_mission_sainik_delegates.sql. Safe to run more than once.
create or replace function public.qbank_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.qbank_actor_role() in ('Admin', 'Administrator', 'Co-Admin', 'Computer Staffs'), false)
      or exists (
        select 1
        from public.portal_users pu
        join public.mission_sainik_delegates d on d.staff_profile_id = pu.staff_profile_id
        where auth.uid() is not null
          and regexp_replace(lower(trim(pu.username)), '[^a-z0-9._-]', '_', 'g')
              || '.staff@guidancekhangabok.in'
              = lower(coalesce(auth.jwt() ->> 'email', ''))
      )
$$;
grant execute on function public.qbank_is_admin() to anon, authenticated;

-- check: should list true for Johnson and Sumanta when they are signed in; as SQL-editor user it shows the rule only
select pg_get_functiondef('public.qbank_is_admin()'::regprocedure) like '%mission_sainik_delegates%' as delegates_restored;
