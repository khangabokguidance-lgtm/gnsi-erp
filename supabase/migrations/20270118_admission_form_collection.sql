-- 20270118_admission_form_collection.sql — Admissions → Form Collection.
-- One row per admission / entrance form: when it was taken (sold or given to a parent), when it came back filled
-- in, the fee paid on it, its status, and — once checked — the Entrance exam candidate it became (roll number,
-- admit card, test day, marks and admission then run in the Entrance module as before).
-- Staff-only (no public / anon access). Any staff can view; only admins and the named editors below can enter data.
-- Safe to run more than once.
create table if not exists public.admission_forms (
  id            bigint generated always as identity primary key,
  session       text not null default '2027-28',
  form_no       text not null,
  student_name  text not null,
  course        text not null,                 -- Foundation | Navodaya | Sainik | RMS | Combined
  current_class text,
  school        text,
  phone         text,                          -- parent's number, for follow-up calls (staff only)
  taken_on      date not null default current_date,
  received_on   date,                          -- date the filled form came back (empty while only taken)
  fee_paid      numeric,                       -- what was actually paid on this form; empty = nothing recorded
  pay_mode      text,
  receipt_no    text,
  status        text not null default 'Taken', -- Taken | Submitted | Incomplete | Verified | Cancelled
  remarks       text,
  exam_id       text,                          -- linked entrance_exams.id once a roll number is given
  candidate_id  text,                          -- linked entrance_candidates.id
  received_by   text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index if not exists admission_forms_session_form_no on public.admission_forms (session, upper(form_no));
create index if not exists admission_forms_session_idx on public.admission_forms (session, status);

-- Who may ENTER data (add, edit, give roll numbers, delete): admins, plus the staff named in
-- admission_form_editors (matched on a word of their portal name or username, any case).
-- Every other signed-in staff member can open the page and VIEW only.
-- To add or remove someone later:  insert into public.admission_form_editors values ('name');
--                                  delete from public.admission_form_editors where name_key = 'name';
create table if not exists public.admission_form_editors (name_key text primary key);
insert into public.admission_form_editors (name_key) values
  ('jemsh'), ('ranbir'), ('praveen'), ('prabin')     -- Prabin = another spelling of Praveen seen in staff records
on conflict do nothing;
alter table public.admission_form_editors enable row level security;
drop policy if exists admission_form_editors_read on public.admission_form_editors;
create policy admission_form_editors_read on public.admission_form_editors for select to authenticated using (public.qbank_is_staff());
revoke all on public.admission_form_editors from anon;
grant select on public.admission_form_editors to authenticated;

create or replace function public.admission_forms_can_write()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.qbank_is_admin(), false) or exists (
    select 1
      from public.portal_users pu
      join public.admission_form_editors e
        on lower(coalesce(pu.name, '')) ~ ('\m' || e.name_key || '\M')
        or lower(coalesce(pu.username, '')) ~ ('\m' || e.name_key || '\M')
     where auth.uid() is not null
       and regexp_replace(lower(trim(pu.username)), '[^a-z0-9._-]', '_', 'g') || '.staff@guidancekhangabok.in'
           = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
$$;
revoke all on function public.admission_forms_can_write() from public;
grant execute on function public.admission_forms_can_write() to authenticated;

alter table public.admission_forms enable row level security;
drop policy if exists admission_forms_staff on public.admission_forms;
drop policy if exists admission_forms_read on public.admission_forms;
drop policy if exists admission_forms_insert on public.admission_forms;
drop policy if exists admission_forms_update on public.admission_forms;
drop policy if exists admission_forms_delete on public.admission_forms;
create policy admission_forms_read on public.admission_forms for select to authenticated using (public.qbank_is_staff());
create policy admission_forms_insert on public.admission_forms for insert to authenticated with check (public.admission_forms_can_write());
create policy admission_forms_update on public.admission_forms for update to authenticated
  using (public.admission_forms_can_write()) with check (public.admission_forms_can_write());
create policy admission_forms_delete on public.admission_forms for delete to authenticated using (public.qbank_is_admin());
revoke all on public.admission_forms from anon;
grant select, insert, update, delete on public.admission_forms to authenticated;

-- check: should return two rows
select tablename from pg_tables where schemaname = 'public' and tablename in ('admission_forms', 'admission_form_editors');
-- check who can enter data: should list Jemsh, Ranbir and Praveen. If someone is missing, their portal name is spelt
-- differently: add that spelling to admission_form_editors (see above).
select pu.name, pu.username, pu.role from public.portal_users pu join public.admission_form_editors e
  on lower(coalesce(pu.name, '')) ~ ('\m' || e.name_key || '\M') or lower(coalesce(pu.username, '')) ~ ('\m' || e.name_key || '\M');
