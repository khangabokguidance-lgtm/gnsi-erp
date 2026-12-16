-- Navodaya Mayek Question Maker: questions are kept in named projects (one project = one paper), and the admin chooses which teachers may use the maker.
-- Safe to run more than once. Run after 20270121_navodaya_mayek_questions.sql.
create table if not exists public.navodaya_mayek_projects (
  id          bigserial primary key,
  name        text not null,
  paper       jsonb not null default '{}'::jsonb,   -- title, class, date, time, marks … as typed in the Print box
  created_by  text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.navodaya_mayek_projects enable row level security;
drop policy if exists navodaya_mayek_projects_staff on public.navodaya_mayek_projects;
create policy navodaya_mayek_projects_staff on public.navodaya_mayek_projects for all to authenticated using (public.qbank_is_staff()) with check (public.qbank_is_staff());

alter table public.navodaya_mayek_questions add column if not exists project_id bigint references public.navodaya_mayek_projects (id) on delete cascade;
create index if not exists navodaya_mayek_questions_project_idx on public.navodaya_mayek_questions (project_id, section, position, id);
