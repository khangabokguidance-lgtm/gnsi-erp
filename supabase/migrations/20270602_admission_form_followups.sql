-- 20270602_admission_form_followups.sql — Admissions → Form Collection → Follow-up.
--   admission_form_followups  one row per phone call / note about a form that was taken but not brought back.
-- Staff-only, like admission_forms: any staff can read; admins and the Form Collection editors add notes; admins delete.
-- The change history shown in the form window comes from admission_form_audit (trigger admission_forms_audit),
-- which the live database already has. Photos taken for a form go to the private 'gnsi' bucket under
-- student_photos/admission_forms/ (already open to staff by 20261019_student_photos_storage_write.sql).
-- Safe to run more than once.

-- ── Follow-up calls ─────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.admission_form_followups (
  id          bigint generated always as identity primary key,
  form_id     bigint not null references public.admission_forms(id) on delete cascade,
  note        text,
  outcome     text,            -- Will bring the form | Not reachable | Call again later | Not interested | Other
  next_call   date,
  by_name     text,
  created_at  timestamptz not null default now()
);
create index if not exists admission_form_followups_form_idx on public.admission_form_followups (form_id, created_at desc);

alter table public.admission_form_followups enable row level security;
drop policy if exists admission_form_followups_read on public.admission_form_followups;
drop policy if exists admission_form_followups_insert on public.admission_form_followups;
drop policy if exists admission_form_followups_delete on public.admission_form_followups;
create policy admission_form_followups_read on public.admission_form_followups for select to authenticated using (public.qbank_is_staff());
create policy admission_form_followups_insert on public.admission_form_followups for insert to authenticated with check (public.admission_forms_can_write());
create policy admission_form_followups_delete on public.admission_form_followups for delete to authenticated using (public.qbank_is_admin());
revoke all on public.admission_form_followups from anon;
grant select, insert, delete on public.admission_form_followups to authenticated;

notify pgrst, 'reload schema';

-- check: should return one row
select tablename from pg_tables where schemaname = 'public' and tablename = 'admission_form_followups';
