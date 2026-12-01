-- Mission Sainik Panel: only a TRUE admin (role Admin, Administrator or Co-Admin) may add, change or remove panel members.
-- Until now the panel followed public.qbank_is_admin(), which also lets the Mission Sainik delegates (Johnson, Sumanta) and
-- Computer Staffs in. They keep every other Mission Sainik admin power; only the Panel is tightened. Reading is unchanged.
-- Safe to re-run.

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

drop policy if exists mission_sainik_panel_admin_write on public.mission_sainik_panel;
create policy mission_sainik_panel_admin_write on public.mission_sainik_panel as restrictive for insert to authenticated
  with check (public.mission_sainik_is_true_admin());
drop policy if exists mission_sainik_panel_admin_upd on public.mission_sainik_panel;
create policy mission_sainik_panel_admin_upd on public.mission_sainik_panel as restrictive for update to authenticated
  using (public.mission_sainik_is_true_admin()) with check (public.mission_sainik_is_true_admin());
drop policy if exists mission_sainik_panel_admin_del on public.mission_sainik_panel;
create policy mission_sainik_panel_admin_del on public.mission_sainik_panel as restrictive for delete to authenticated
  using (public.mission_sainik_is_true_admin());
