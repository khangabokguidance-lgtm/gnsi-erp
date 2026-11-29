-- Server-side versions of rules the app only enforced on screen. The first two follow the admin's "Setter rules" switch (enforce_setters),
-- admins always pass; the audit rule is always on.
--   1. Editing / soft-deleting a question: only its author, or (Pre Mock / Mega) a setter of that section.
--   2. Sign-off: only as yourself, and not by someone who set questions in that section.
--   3. Audit rows: the actor is the logged-in user, never a name typed by the client.

create or replace function public.mission_sainik_guard_edit()
returns trigger language plpgsql as $$
declare a record; ok boolean;
begin
  if auth.uid() is null or not public.mission_sainik_flag('enforce_setters') or public.qbank_is_admin() then return new; end if;
  if new.series not in ('pre', 'mega', 'practice') then return new; end if;
  if new.series is distinct from old.series or new.test_no is distinct from old.test_no or new.section is distinct from old.section then return new; end if;   -- re-filing is checked by mission_sainik_enforce_setters
  select * into a from public.mission_sainik_actor();
  if a.login_name is null then raise exception 'The database could not identify you, so the change was not saved.' using errcode = '42501'; end if;
  if old.uploaded_by is not distinct from a.login_name then return new; end if;                     -- your own question
  if old.series = 'practice' or public.mission_sainik_flag('pre_versions') then
    raise exception 'Only the teacher who set this question (or an admin) can change it.' using errcode = '42501';
  end if;
  ok := public.mission_sainik_is_setter(old.series, old.test_no, old.section, a.full_name);
  if ok is null then return new; end if;                                                            -- setters not known to the database
  if not ok then raise exception 'Only a setter of this section (or an admin) can change its questions.' using errcode = '42501'; end if;
  return new;
end $$;
drop trigger if exists mission_sainik_questions_b_guard_edit on public.mission_sainik_questions;
create trigger mission_sainik_questions_b_guard_edit before update on public.mission_sainik_questions
  for each row execute function public.mission_sainik_guard_edit();

create or replace function public.mission_sainik_guard_signoff()
returns trigger language plpgsql as $$
declare a record; mine boolean; others boolean;
begin
  if auth.uid() is null or not public.mission_sainik_flag('enforce_setters') or public.qbank_is_admin() then return new; end if;
  select * into a from public.mission_sainik_actor();
  if a.login_name is null then raise exception 'The database could not identify you, so the sign-off was not saved.' using errcode = '42501'; end if;
  if lower(btrim(coalesce(new.verified_by, ''))) not in (lower(btrim(a.login_name)), lower(btrim(coalesce(a.full_name, '')))) then
    raise exception 'You can only verify as yourself.' using errcode = '42501';
  end if;
  select exists (select 1 from public.mission_sainik_questions q where q.series = new.series and q.test_no = new.test_no and q.section = new.section and q.deleted_at is null and q.uploaded_by is not distinct from a.login_name) into mine;
  select exists (select 1 from public.mission_sainik_questions q where q.series = new.series and q.test_no = new.test_no and q.section = new.section and q.deleted_at is null and q.uploaded_by is distinct from a.login_name) into others;
  if mine and (new.series <> 'mega' or not others) then
    raise exception 'A different panel member (not the uploader) must verify.' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists mission_sainik_signoffs_guard on public.mission_sainik_signoffs;
create trigger mission_sainik_signoffs_guard before insert or update on public.mission_sainik_signoffs
  for each row execute function public.mission_sainik_guard_signoff();

create or replace function public.mission_sainik_audit_actor()
returns trigger language plpgsql as $$
declare a record;
begin
  if auth.uid() is null then return new; end if;
  select * into a from public.mission_sainik_actor();
  if a.login_name is not null then new.actor := a.login_name; end if;
  new.at := now();
  return new;
end $$;
drop trigger if exists mission_sainik_audit_actor on public.mission_sainik_audit;
create trigger mission_sainik_audit_actor before insert on public.mission_sainik_audit
  for each row execute function public.mission_sainik_audit_actor();
