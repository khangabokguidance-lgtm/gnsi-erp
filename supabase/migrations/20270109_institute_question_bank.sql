-- Institute Question bank: every question a teacher uploads beyond what a practice set needs, for all subjects. ONLY ADMINS CAN READ IT.
-- Teachers can add to it (insert) but never read it back; admins can read, edit and delete. Safe to run more than once.

-- the same helpers the Question Bank rules use (repeated so this file runs on its own)
create or replace function public.qbank_actor_role()
returns text language sql stable security definer set search_path = public as $$
  select pu.role from public.portal_users pu
  where auth.uid() is not null
    and regexp_replace(lower(trim(pu.username)), '[^a-z0-9._-]', '_', 'g') || '.staff@guidancekhangabok.in' = lower(coalesce(auth.jwt() ->> 'email', ''))
  limit 1
$$;
create or replace function public.qbank_is_staff() returns boolean language sql stable security definer set search_path = public as $$
  select public.qbank_actor_role() is not null
$$;
create or replace function public.qbank_is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.qbank_actor_role() in ('Admin', 'Administrator', 'Co-Admin'), false)
$$;
grant execute on function public.qbank_actor_role() to anon, authenticated;
grant execute on function public.qbank_is_staff()   to anon, authenticated;
grant execute on function public.qbank_is_admin()   to anon, authenticated;

create table if not exists public.institute_question_bank (
  id           bigserial primary key,
  created_at   timestamptz not null default now(),
  subject      text not null,                 -- the section / subject it was uploaded for (Mathematics, Reasoning, …)
  subject_key  text,
  question     text not null,
  option_a     text, option_b text, option_c text, option_d text,
  answer       text check (answer is null or answer in ('A', 'B', 'C', 'D')),
  explanation  text,
  topic        text,
  difficulty   text,
  passage      text,
  image_data   text,
  series       text,                          -- where it was uploaded from (practice)
  test_no      integer,
  section      text,
  uploaded_by  text,
  pyq_score    integer,                       -- 0–100: how closely it matches a previous-year question
  pyq_ref      text,                          -- e.g. “2022 Q14 · Natural Numbers”
  reason       text
);
create index if not exists institute_question_bank_idx on public.institute_question_bank (subject, created_at desc);

alter table public.institute_question_bank enable row level security;
drop policy if exists institute_bank_read_admin   on public.institute_question_bank;
drop policy if exists institute_bank_insert_staff on public.institute_question_bank;
drop policy if exists institute_bank_update_admin on public.institute_question_bank;
drop policy if exists institute_bank_delete_admin on public.institute_question_bank;
create policy institute_bank_read_admin   on public.institute_question_bank for select to authenticated using (public.qbank_is_admin());
create policy institute_bank_insert_staff on public.institute_question_bank for insert to authenticated with check (public.qbank_is_staff());
create policy institute_bank_update_admin on public.institute_question_bank for update to authenticated using (public.qbank_is_admin()) with check (public.qbank_is_admin());
create policy institute_bank_delete_admin on public.institute_question_bank for delete to authenticated using (public.qbank_is_admin());
grant usage, select on sequence public.institute_question_bank_id_seq to authenticated;

notify pgrst, 'reload schema';
