-- Mission Sainik roll call, part 2: Late / Half-day statuses, holidays, a teacher per group, same-day lock and an edit log.
-- Self-contained: it creates the roll-call table first if 20261228 has not been run, so run this one file on its own (or after 20261228). Safe to re-run.
--   • status: P present · A absent · D late · H half day · L leave (the note column holds the reason)
--   • non-admin staff can change only TODAY's roll (India time); an admin can correct any day
--   • if a group has teachers listed, only they (or an admin) can take that group's roll; no teachers listed = any staff member
--   • every change to the roll is written to mission_sainik_roll_log by the database itself (nobody can edit the log)

-- ── Part 1: the roll-call table (same as 20261228; skipped when it already exists) ──
create table if not exists public.mission_sainik_rollcall (
  roll_date   date not null,
  student_id  text not null,
  group_name  text not null default '',
  status      text not null check (status in ('P', 'A', 'L', 'D', 'H')),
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

-- ── Part 2: the advanced features ──
alter table public.mission_sainik_rollcall drop constraint if exists mission_sainik_rollcall_status_check;
alter table public.mission_sainik_rollcall add constraint mission_sainik_rollcall_status_check check (status in ('P', 'A', 'L', 'D', 'H'));

-- Holidays (kind 'holiday') and extra working days (kind 'working', e.g. a Sunday class). Sundays are off unless a 'working' row says otherwise.
create table if not exists public.mission_sainik_roll_days (
  roll_date date primary key,
  kind text not null check (kind in ('holiday', 'working')),
  title text not null default '',
  set_by text, set_at timestamptz not null default now()
);
create table if not exists public.mission_sainik_roll_teachers (
  group_name text not null,
  staff_name text not null,
  primary key (group_name, staff_name)
);
create table if not exists public.mission_sainik_roll_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor text,
  action text not null,                       -- mark · change · remove
  roll_date date not null, group_name text, student_id text not null,
  old_status text, new_status text, old_note text, new_note text
);
create index if not exists mission_sainik_roll_log_day_idx on public.mission_sainik_roll_log (roll_date, group_name);

alter table public.mission_sainik_roll_days enable row level security;
alter table public.mission_sainik_roll_teachers enable row level security;
alter table public.mission_sainik_roll_log enable row level security;
drop policy if exists msr_days_read on public.mission_sainik_roll_days;
create policy msr_days_read on public.mission_sainik_roll_days for select to authenticated using (public.qbank_is_staff());
drop policy if exists msr_days_write on public.mission_sainik_roll_days;
create policy msr_days_write on public.mission_sainik_roll_days for all to authenticated using (public.qbank_is_admin()) with check (public.qbank_is_admin());
drop policy if exists msr_teachers_read on public.mission_sainik_roll_teachers;
create policy msr_teachers_read on public.mission_sainik_roll_teachers for select to authenticated using (public.qbank_is_staff());
drop policy if exists msr_teachers_write on public.mission_sainik_roll_teachers;
create policy msr_teachers_write on public.mission_sainik_roll_teachers for all to authenticated using (public.qbank_is_admin()) with check (public.qbank_is_admin());
drop policy if exists msr_log_read on public.mission_sainik_roll_log;
create policy msr_log_read on public.mission_sainik_roll_log for select to authenticated using (public.qbank_is_staff());
-- no write policy on the log: only the trigger below writes it

create or replace function public.mission_sainik_rollcall_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare a record; d date; g text; today date := (now() at time zone 'Asia/Kolkata')::date; has_t boolean; ok boolean;
begin
  if tg_op = 'DELETE' then d := old.roll_date; g := old.group_name; else d := new.roll_date; g := new.group_name; end if;
  select * into a from public.mission_sainik_actor();
  if auth.uid() is null or public.qbank_is_admin() then
    if tg_op <> 'DELETE' and a.login_name is not null then new.marked_by := a.login_name; end if;
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if a.login_name is null then raise exception 'The database could not identify you, so the roll was not saved. Ask an admin to check your portal login.' using errcode = '42501'; end if;
  if d is distinct from today then raise exception 'Only an admin can change the roll of another day.' using errcode = '42501'; end if;
  select exists (select 1 from public.mission_sainik_roll_teachers t where t.group_name = g) into has_t;
  if has_t then
    select exists (select 1 from public.mission_sainik_roll_teachers t where t.group_name = g
      and lower(btrim(t.staff_name)) in (lower(btrim(a.login_name)), lower(btrim(coalesce(a.full_name, ''))))) into ok;
    if not ok then raise exception 'Only the teacher of % (or an admin) can take its roll.', g using errcode = '42501'; end if;
  end if;
  if tg_op <> 'DELETE' then new.marked_by := a.login_name; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists mission_sainik_rollcall_a_guard on public.mission_sainik_rollcall;
create trigger mission_sainik_rollcall_a_guard before insert or update or delete on public.mission_sainik_rollcall
  for each row execute function public.mission_sainik_rollcall_guard();

create or replace function public.mission_sainik_rollcall_log_fn()
returns trigger language plpgsql security definer set search_path = public as $$
declare a record; nm text;
begin
  select * into a from public.mission_sainik_actor();
  nm := coalesce(a.full_name, a.login_name, 'system');
  if tg_op = 'INSERT' then
    insert into public.mission_sainik_roll_log (actor, action, roll_date, group_name, student_id, new_status, new_note)
      values (nm, 'mark', new.roll_date, new.group_name, new.student_id, new.status, new.note);
  elsif tg_op = 'UPDATE' then
    if new.status is distinct from old.status or new.note is distinct from old.note then
      insert into public.mission_sainik_roll_log (actor, action, roll_date, group_name, student_id, old_status, new_status, old_note, new_note)
        values (nm, 'change', new.roll_date, new.group_name, new.student_id, old.status, new.status, old.note, new.note);
    end if;
  else
    insert into public.mission_sainik_roll_log (actor, action, roll_date, group_name, student_id, old_status, old_note)
      values (nm, 'remove', old.roll_date, old.group_name, old.student_id, old.status, old.note);
  end if;
  return null;
end $$;
drop trigger if exists mission_sainik_rollcall_z_log on public.mission_sainik_rollcall;
create trigger mission_sainik_rollcall_z_log after insert or update or delete on public.mission_sainik_rollcall
  for each row execute function public.mission_sainik_rollcall_log_fn();
