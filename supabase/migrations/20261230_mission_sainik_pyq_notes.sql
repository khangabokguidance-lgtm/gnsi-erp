-- Mission Sainik → Sainik PYQs: teacher notes, difficulty tags and error reports on the AISSEE previous-year questions.
-- The questions themselves are read-only files (public/sainik-pyq); these tables only hold what teachers add.
-- A question is identified by "<year>-<question no>" (e.g. 2024-53). Staff read and write notes/tags and file reports;
-- only an admin can mark a report fixed or rejected, or delete one. Safe to re-run.

create table if not exists public.mission_sainik_pyq_notes (
  qid         text primary key,
  note        text not null default '',
  difficulty  text check (difficulty in ('easy', 'medium', 'expert')),
  updated_by  text,
  updated_at  timestamptz not null default now()
);

create table if not exists public.mission_sainik_pyq_reports (
  id           bigint generated always as identity primary key,
  qid          text not null,
  kind         text not null default 'other' check (kind in ('answer', 'typo', 'option', 'figure', 'chapter', 'other')),
  message      text not null default '',
  reported_by  text,
  created_at   timestamptz not null default now(),
  status       text not null default 'open' check (status in ('open', 'fixed', 'rejected')),
  resolved_by  text,
  resolved_at  timestamptz,
  reply        text
);
create index if not exists mission_sainik_pyq_reports_status_idx on public.mission_sainik_pyq_reports (status, created_at desc);
create index if not exists mission_sainik_pyq_reports_qid_idx on public.mission_sainik_pyq_reports (qid);

alter table public.mission_sainik_pyq_notes enable row level security;
drop policy if exists mission_sainik_pyq_notes_read on public.mission_sainik_pyq_notes;
create policy mission_sainik_pyq_notes_read on public.mission_sainik_pyq_notes for select to authenticated using (public.qbank_is_staff());
drop policy if exists mission_sainik_pyq_notes_write on public.mission_sainik_pyq_notes;
create policy mission_sainik_pyq_notes_write on public.mission_sainik_pyq_notes for all to authenticated using (public.qbank_is_staff()) with check (public.qbank_is_staff());

alter table public.mission_sainik_pyq_reports enable row level security;
drop policy if exists mission_sainik_pyq_reports_read on public.mission_sainik_pyq_reports;
create policy mission_sainik_pyq_reports_read on public.mission_sainik_pyq_reports for select to authenticated using (public.qbank_is_staff());
drop policy if exists mission_sainik_pyq_reports_insert on public.mission_sainik_pyq_reports;
create policy mission_sainik_pyq_reports_insert on public.mission_sainik_pyq_reports for insert to authenticated with check (public.qbank_is_staff() and status = 'open');
drop policy if exists mission_sainik_pyq_reports_resolve on public.mission_sainik_pyq_reports;
create policy mission_sainik_pyq_reports_resolve on public.mission_sainik_pyq_reports for update to authenticated using (public.qbank_is_admin()) with check (public.qbank_is_admin());
drop policy if exists mission_sainik_pyq_reports_delete on public.mission_sainik_pyq_reports;
create policy mission_sainik_pyq_reports_delete on public.mission_sainik_pyq_reports for delete to authenticated using (public.qbank_is_admin());
