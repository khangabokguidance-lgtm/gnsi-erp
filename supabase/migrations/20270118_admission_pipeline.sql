-- Admission pipeline (Admissions → Pipeline): follows each Reception enquiry from inquiry to admission,
-- one admission session at a time:
--   Inquiry → Form issued → Form submitted → Entrance test / OOPT → Result → Counselling & concession → Admitted (or Dropped)
-- The enquiry stays the one record (Reception keeps seeing it); "Admitted" creates the normal `admissions` row (GCC),
-- which then goes on to fees and enrolment as usual.
--
-- Additive and safe to re-run: only new columns and one small settings table. No existing data is changed.

alter table if exists public.reception_enquiries
  add column if not exists session          text,                          -- admission session, as in admission_sessions.session_name (e.g. 2027-2028)
  add column if not exists pipeline_stage   text,                          -- inquiry | form_issued | form_submitted | test | result | counselling | admitted | dropped
  add column if not exists pipeline         jsonb not null default '{}'::jsonb, -- form no, roll no, marks, rank, result, concession, stage dates, history
  add column if not exists admitted_gcc     integer,                       -- admissions.gcc_no once admitted
  add column if not exists stage_changed_at timestamptz;

create index if not exists reception_enquiries_pipeline_idx on public.reception_enquiries (session, pipeline_stage);

-- Per-session settings for the pipeline: seats per course, form-number prefix, test / OOPT dates, WhatsApp texts.
create table if not exists public.admission_pipeline_settings (
  session    text primary key,
  settings   jsonb not null default '{}'::jsonb,
  updated_by text,
  updated_at timestamptz not null default now()
);

alter table public.admission_pipeline_settings enable row level security;

-- Staff only (same rule as the admission portal tables).
do $$
declare cond text;
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'qbank_is_staff') then
    cond := 'public.qbank_is_staff()';
  else
    cond := 'auth.uid() is not null';
  end if;
  execute 'drop policy if exists admission_pipeline_settings_staff_all on public.admission_pipeline_settings';
  execute format('create policy admission_pipeline_settings_staff_all on public.admission_pipeline_settings for all using (%s) with check (%s)', cond, cond);
end $$;

notify pgrst, 'reload schema';
