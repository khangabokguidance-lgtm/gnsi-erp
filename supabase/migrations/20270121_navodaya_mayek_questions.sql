-- Navodaya Meetei Mayek question maker: the question bank behind the "Navodaya Mayek Maker" page (admins and Computer Staffs).
-- Safe to run more than once.
create table if not exists public.navodaya_mayek_questions (
  id          bigserial primary key,
  section     text not null check (section in ('mental', 'arithmetic', 'language')),
  question    text not null,
  option_a    text not null,
  option_b    text not null,
  option_c    text not null,
  option_d    text not null,
  answer      text not null check (answer in ('A', 'B', 'C', 'D')),
  note        text,
  position    integer not null default 0,
  created_by  text,
  created_at  timestamptz not null default now()
);
create index if not exists navodaya_mayek_questions_idx on public.navodaya_mayek_questions (section, position, id);
alter table public.navodaya_mayek_questions enable row level security;
drop policy if exists navodaya_mayek_questions_staff on public.navodaya_mayek_questions;
create policy navodaya_mayek_questions_staff on public.navodaya_mayek_questions for all to authenticated using (public.qbank_is_staff()) with check (public.qbank_is_staff());
