-- Mission Sainik Practice Maker: a practice question may be uploaded without its answer key (it can be added later).
-- Pre Mock / Mega Mock / Daily papers still require the answer (the app checks it); the column now allows NULL,
-- and when an answer is given it must still be A, B, C or D. Safe to re-run.
alter table public.mission_sainik_questions alter column answer drop not null;
alter table public.mission_sainik_questions drop constraint if exists mission_sainik_questions_answer_check;
alter table public.mission_sainik_questions add constraint mission_sainik_questions_answer_check
  check (answer is null or answer in ('A', 'B', 'C', 'D'));
alter table public.mission_sainik_questions drop constraint if exists mission_sainik_questions_answer_required_for_papers;
alter table public.mission_sainik_questions add constraint mission_sainik_questions_answer_required_for_papers
  check (answer is not null or series = 'practice') not valid;
