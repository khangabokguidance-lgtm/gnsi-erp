-- Mission Foundation Question maker: review notes on a paper and a recycle bin for deleted questions. Safe to run more than once.
alter table public.mission_foundation_questions add column if not exists deleted_at timestamptz;
alter table public.mission_foundation_questions add column if not exists deleted_by text;
create index if not exists mission_foundation_questions_live on public.mission_foundation_questions (test_id, subject) where deleted_at is null;

create table if not exists public.mission_foundation_notes (
  id          uuid primary key default gen_random_uuid(),
  test_id     uuid not null references public.mission_foundation_tests(id) on delete cascade,
  subject     text not null,
  note        text not null,
  status      text not null default 'open' check (status in ('open', 'resolved')),
  created_by  text,
  created_at  timestamptz not null default now(),
  resolved_by text,
  resolved_at timestamptz
);
create index if not exists mission_foundation_notes_test on public.mission_foundation_notes (test_id, subject);
alter table public.mission_foundation_notes enable row level security;
drop policy if exists mission_foundation_notes_staff on public.mission_foundation_notes;
create policy mission_foundation_notes_staff on public.mission_foundation_notes for all to authenticated using (public.qbank_is_staff()) with check (public.qbank_is_staff());

notify pgrst, 'reload schema';
