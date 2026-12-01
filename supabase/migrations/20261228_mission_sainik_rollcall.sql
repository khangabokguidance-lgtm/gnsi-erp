-- Mission Sainik daily roll call: one row per student per day (P = present, A = absent, L = leave).
-- Any signed-in staff member can take and correct the roll; nobody outside staff can read it. Safe to re-run.
-- The group a student belongs to is saved with the row, so old rolls keep their group when the groups are rebuilt.
create table if not exists public.mission_sainik_rollcall (
  roll_date   date not null,
  student_id  text not null,
  group_name  text not null default '',
  status      text not null check (status in ('P', 'A', 'L')),
  note        text,
  marked_by   text,
  marked_at   timestamptz not null default now(),
  primary key (roll_date, student_id)
);
create index if not exists mission_sainik_rollcall_student_idx on public.mission_sainik_rollcall (student_id, roll_date);

alter table public.mission_sainik_rollcall enable row level security;
drop policy if exists mission_sainik_rollcall_read on public.mission_sainik_rollcall;
create policy mission_sainik_rollcall_read on public.mission_sainik_rollcall for select to authenticated using (public.qbank_is_staff());
drop policy if exists mission_sainik_rollcall_write on public.mission_sainik_rollcall;
create policy mission_sainik_rollcall_write on public.mission_sainik_rollcall for all to authenticated using (public.qbank_is_staff()) with check (public.qbank_is_staff());
