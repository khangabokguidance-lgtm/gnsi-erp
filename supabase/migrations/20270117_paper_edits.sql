-- 20270117_paper_edits.sql — the Paper editor's (Advanced editor's) changes, saved online so every device and every staff member
-- sees the same edited paper in the preview, the print and the editor. One row per paper (key = the paper's title).
-- Staff-only, like the question bank. Safe to run more than once.
create table if not exists public.paper_edits (
  key        text primary key,
  h          text not null,                -- the edited paper body
  o          jsonb not null default '{}',  -- the editor's layout choices (font, size, columns …)
  saved_by   text,
  saved_at   timestamptz not null default now(),
  user_id    uuid default auth.uid()
);
alter table public.paper_edits enable row level security;
drop policy if exists paper_edits_staff on public.paper_edits;
create policy paper_edits_staff on public.paper_edits for all to authenticated
  using (public.qbank_is_staff()) with check (public.qbank_is_staff());
revoke all on public.paper_edits from anon;
grant select, insert, update, delete on public.paper_edits to authenticated;

-- check: should return one row
select tablename from pg_tables where schemaname = 'public' and tablename = 'paper_edits';
