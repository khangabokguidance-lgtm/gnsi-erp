-- ============================================================================
-- Mission Sainik <-> Mission Foundation parity: the tables and columns the missing features need.
-- Nothing in the app depends on this file yet — run it once in the Supabase SQL editor (safe to run more than once), then the screens can be added:
--   Foundation:  exam seating plans (mission_foundation_settings), question embargo + recycle bin (columns on mission_foundation_questions)
--   Sainik:      group chat (mission_sainik_messages), chapter-teaching tracker (mission_sainik_teaching), prizes given (mission_sainik_prizes)
-- Staff only, same rule as the rest: needs public.qbank_is_staff() from 20260925_qbank_rls.sql.
-- ============================================================================

-- ── Foundation: small key/value settings (seating plan per test: 'arrange:<test id>', embargo: 'embargo') ──
create table if not exists public.mission_foundation_settings (
  key         text primary key,
  value       text,
  updated_by  text,
  updated_at  timestamptz not null default now()
);

-- ── Foundation: recycle bin for questions (soft delete) ──
alter table public.mission_foundation_questions add column if not exists deleted_at timestamptz;
alter table public.mission_foundation_questions add column if not exists deleted_by text;
create index if not exists mission_foundation_questions_deleted on public.mission_foundation_questions (deleted_at);

-- ── Sainik: teachers' group chat ──
create table if not exists public.mission_sainik_messages (
  id           uuid primary key default gen_random_uuid(),
  author       text not null,
  body         text,
  link_url     text,
  file_path    text,                                   -- path in the private 'teacher-materials' bucket
  file_name    text,
  created_at   timestamptz not null default now()
);
create index if not exists mission_sainik_messages_at_idx on public.mission_sainik_messages (created_at desc);

-- ── Sainik: chapters taught before each Pre Mock test ──
create table if not exists public.mission_sainik_teaching (
  id          uuid primary key default gen_random_uuid(),
  test_no     integer not null,
  subject     text not null,
  chapter     text not null,
  done        boolean not null default false,
  taught_by   text,
  taught_on   date,
  updated_at  timestamptz not null default now(),
  unique (test_no, subject, chapter)
);

-- ── Sainik: prizes handed over ──
create table if not exists public.mission_sainik_prizes (
  id            uuid primary key default gen_random_uuid(),
  scope         text not null,                         -- 'pre:3' (a test), 'pre:0' (whole series), 'mega:0' …
  award_key     text not null,
  award         text,
  student_key   text not null,                         -- GCC number, or the name when there is none
  student_name  text,
  batch         text,
  given         boolean not null default false,
  given_on      date,
  given_by      text,
  updated_at    timestamptz not null default now(),
  unique (scope, award_key, student_key)
);

do $$
declare t text;
begin
  foreach t in array array['mission_foundation_settings', 'mission_sainik_messages', 'mission_sainik_teaching', 'mission_sainik_prizes']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_staff', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.qbank_is_staff()) with check (public.qbank_is_staff())', t || '_staff', t);
  end loop;
end $$;

-- Live chat for Sainik too.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'mission_sainik_messages') then
    execute 'alter publication supabase_realtime add table public.mission_sainik_messages';
  end if;
end $$;
