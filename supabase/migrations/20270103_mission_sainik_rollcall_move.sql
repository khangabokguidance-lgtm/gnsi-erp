-- Mission Sainik · Roll call: every staff member may move a student to another group (or add an unplaced one).
-- Only the roll-call groups row ('rollcall_groups') is opened up; every other setting stays admin-only.
-- Taking a student out of the groups is still admin-only in the app. Every change is logged in mission_sainik_audit.

drop policy if exists mission_sainik_settings_rollcall_move on public.mission_sainik_settings;
create policy mission_sainik_settings_rollcall_move on public.mission_sainik_settings for update to authenticated
  using (public.qbank_is_staff() and key = 'rollcall_groups')
  with check (public.qbank_is_staff() and key = 'rollcall_groups');

-- The app saves with an upsert (INSERT … ON CONFLICT DO UPDATE), which also checks the INSERT policies.
drop policy if exists mission_sainik_settings_rollcall_move_ins on public.mission_sainik_settings;
create policy mission_sainik_settings_rollcall_move_ins on public.mission_sainik_settings for insert to authenticated
  with check (public.qbank_is_staff() and key = 'rollcall_groups');
