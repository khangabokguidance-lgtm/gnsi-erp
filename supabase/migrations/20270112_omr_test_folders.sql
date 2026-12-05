-- 20270112_omr_test_folders.sql — a folder per test in the OMR tab (Mission Sainik and Mission Foundation).
-- Each folder keeps the test's OMR record in the cloud, for every staff device: the answer key typed or loaded, the marks
-- rule, the checked responses, and every scanned sheet (roll, name, answers, fixes) with a small picture of the sheet.
-- Run in the Supabase SQL editor. Safe to run more than once. Staff only (public.qbank_is_staff()).

create table if not exists public.omr_test_folders (
  id bigserial primary key,
  program text not null,                 -- 'sainik' | 'foundation'
  kind text not null,                    -- 'pre' | 'mega' | 'daily' | 'foundation' …
  test_no integer not null,
  test_label text,
  key_text text default '',
  resp_text text default '',
  m_right numeric, m_wrong numeric,
  sheets jsonb not null default '[]'::jsonb,   -- scanned sheets without pictures; picture paths point into the omr-sheets bucket
  sheet_count integer not null default 0,
  checked_count integer not null default 0,
  marks_saved_at timestamptz,
  marks_saved_by text,
  updated_by text,
  updated_at timestamptz not null default now(),
  unique (program, kind, test_no)
);
alter table public.omr_test_folders enable row level security;
drop policy if exists omr_test_folders_staff on public.omr_test_folders;
create policy omr_test_folders_staff on public.omr_test_folders for all to authenticated
  using (public.qbank_is_staff()) with check (public.qbank_is_staff());
revoke all on public.omr_test_folders from anon;
grant select, insert, update, delete on public.omr_test_folders to authenticated;
grant usage, select on sequence public.omr_test_folders_id_seq to authenticated;

-- Pictures of the scanned sheets: a private bucket, staff only, one folder per test: <program>/<kind>/<test_no>/<sheet>.jpg
insert into storage.buckets (id, name, public) values ('omr-sheets', 'omr-sheets', false) on conflict (id) do nothing;
drop policy if exists omr_sheets_staff_read on storage.objects;
drop policy if exists omr_sheets_staff_write on storage.objects;
drop policy if exists omr_sheets_staff_update on storage.objects;
drop policy if exists omr_sheets_staff_delete on storage.objects;
create policy omr_sheets_staff_read on storage.objects for select to authenticated using (bucket_id = 'omr-sheets' and public.qbank_is_staff());
create policy omr_sheets_staff_write on storage.objects for insert to authenticated with check (bucket_id = 'omr-sheets' and public.qbank_is_staff());
create policy omr_sheets_staff_update on storage.objects for update to authenticated using (bucket_id = 'omr-sheets' and public.qbank_is_staff());
create policy omr_sheets_staff_delete on storage.objects for delete to authenticated using (bucket_id = 'omr-sheets' and public.qbank_is_staff());
