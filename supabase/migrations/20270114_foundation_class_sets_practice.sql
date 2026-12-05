-- 20270114_foundation_class_sets_practice.sql — Mission Foundation question sets per class and practice questions.
-- class_name: '' = the common paper every class sits; 'Udaan' / 'Pragati' = that class's own set.
-- set_kind: 'test' = the test paper; 'practice' = practice questions for the same test (never in the test paper or its OMR key).
-- Safe to run more than once. Existing questions stay the common test paper.
alter table public.mission_foundation_questions add column if not exists class_name text not null default '';
alter table public.mission_foundation_questions add column if not exists set_kind text not null default 'test';
alter table public.mission_foundation_questions drop constraint if exists mission_foundation_questions_set_kind_check;
alter table public.mission_foundation_questions add constraint mission_foundation_questions_set_kind_check check (set_kind in ('test', 'practice'));
create index if not exists mission_foundation_questions_set on public.mission_foundation_questions (test_id, set_kind, class_name, subject, position);
