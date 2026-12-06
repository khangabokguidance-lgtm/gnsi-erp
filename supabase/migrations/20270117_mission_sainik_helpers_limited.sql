-- Mission Sainik: Computer Staffs and the named helpers (Johnson, Sumanta) get LIMITED access.
-- They no longer pass the server-side checks for: permanently deleting questions, resetting the paper layout, deleting PYQ reports and
-- print requests, and changing the Syllabus Plan. Only a TRUE admin (Admin / Administrator / Co-Admin) does.
-- public.qbank_is_admin() is NOT touched: the fee, hostel and accounting rules use it too, and the delegates and Computer Staffs
-- still need it (20270113_restore_admin_delegates.sql). Restrictive policies are AND-ed with the existing ones, so this only REMOVES access.
-- Needs 20261231_mission_sainik_panel_true_admins.sql (public.mission_sainik_is_true_admin). Safe to run more than once.

create or replace function public.mission_sainik_is_true_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.qbank_actor_role() in ('Admin', 'Administrator', 'Co-Admin'), false)
$$;
revoke all on function public.mission_sainik_is_true_admin() from public;
grant execute on function public.mission_sainik_is_true_admin() to authenticated;

-- 1. Permanent delete of questions, paper layout reset, PYQ reports, print requests: true admins only
drop policy if exists mission_sainik_questions_admin_del on public.mission_sainik_questions;
create policy mission_sainik_questions_admin_del on public.mission_sainik_questions as restrictive for delete to authenticated
  using (public.mission_sainik_is_true_admin());
drop policy if exists mission_sainik_paper_cfg_admin_del on public.mission_sainik_paper_cfg;
create policy mission_sainik_paper_cfg_admin_del on public.mission_sainik_paper_cfg as restrictive for delete to authenticated
  using (public.mission_sainik_is_true_admin());
drop policy if exists mission_sainik_pyq_reports_delete on public.mission_sainik_pyq_reports;
create policy mission_sainik_pyq_reports_delete on public.mission_sainik_pyq_reports for delete to authenticated
  using (public.mission_sainik_is_true_admin());
drop policy if exists mission_sainik_print_requests_delete on public.mission_sainik_print_requests;
create policy mission_sainik_print_requests_delete on public.mission_sainik_print_requests for delete to authenticated
  using (public.mission_sainik_is_true_admin());

-- 2. Syllabus Plan: with enforcement on, only a true admin may add, change or remove plan rows
create or replace function public.mission_sainik_guard_plan()
returns trigger language plpgsql as $$
begin
  if auth.uid() is not null
     and exists (select 1 from public.mission_sainik_settings where key = 'enforce_plan' and value = 'on')
     and not public.mission_sainik_is_true_admin() then
    raise exception 'Only an admin can change the Syllabus Plan.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
