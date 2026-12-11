-- 20270118_admission_form_collection.sql — Admissions → Form Collection.
-- One row per admission / entrance form: when it was taken (sold or given to a parent), when it came back filled
-- in, the fee paid on it, its status, and — once checked — the Entrance exam candidate it became (roll number,
-- admit card, test day, marks and admission then run in the Entrance module as before).
-- Staff-only, like the other admission tables: no public (anon) access at all.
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

alter table public.admission_forms enable row level security;
drop policy if exists admission_forms_staff on public.admission_forms;
create policy admission_forms_staff on public.admission_forms for all to authenticated
  using (public.qbank_is_staff()) with check (public.qbank_is_staff());
revoke all on public.admission_forms from anon;
grant select, insert, update, delete on public.admission_forms to authenticated;

-- check: should return one row
select tablename from pg_tables where schemaname = 'public' and tablename = 'admission_forms';
