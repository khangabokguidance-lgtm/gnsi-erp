-- Admins (and delegates) may upload questions FOR a section's setter, like Computer staff already could.
-- Before: only 'Computer Staffs' passed the on-behalf branch; any other admin hit "Only the section's setter can add questions here".
-- A real admin must still name a setter of the section (uploaded_by), and the paper-lock / plan-rule triggers still apply.
create or replace function public.mission_sainik_enforce_setters()
returns trigger language plpgsql as $$
declare a record; ok boolean; subj text; quota integer; have integer; moved boolean; as_setter boolean;
begin
  if auth.uid() is null or not public.mission_sainik_flag('enforce_setters') then return new; end if;
  select * into a from public.mission_sainik_actor();
  if a.login_name is null then raise exception 'The database could not identify you, so the question was not saved. Ask an admin to check your portal login.' using errcode = '42501'; end if;

  if tg_op = 'UPDATE' then
    new.uploaded_by := old.uploaded_by;                                        -- the author can never be rewritten
    moved := new.series is distinct from old.series or new.test_no is distinct from old.test_no or new.section is distinct from old.section;
    if not moved or new.series not in ('pre', 'mega', 'practice') or public.qbank_is_admin() then return new; end if;   -- admins re-file; everyone else must be a setter of the target
  else
    if new.series not in ('pre', 'mega', 'practice') then new.uploaded_by := a.login_name; return new; end if;
  end if;

  -- Computer staff: allowed to insert for a setter of this section, stamped with that setter's name.
  if tg_op = 'INSERT' and public.qbank_is_admin() then
    as_setter := public.mission_sainik_is_setter(new.series, new.test_no, new.section, new.uploaded_by);
    if coalesce(btrim(new.uploaded_by), '') = '' or as_setter is false then
      raise exception 'Choose a setter of this section to upload for.' using errcode = '42501';
    end if;
    return new;
  end if;

  if public.qbank_is_admin() then
    raise exception 'Only the section''s setter can add questions here; admins verify, edit, delete and lock.' using errcode = '42501';
  end if;
  ok := public.mission_sainik_is_setter(new.series, new.test_no, new.section, a.full_name);
  if ok is null then
    if tg_op = 'INSERT' then new.uploaded_by := a.login_name; end if;
    return new;
  end if;
  if not ok then
    -- A Pre Mock setter may send overflow to the practice set of their own test, up to one practice set.
    if new.series = 'practice' and public.mission_sainik_is_setter('pre', new.test_no, new.section, a.full_name) is true then
      subj := (public.mission_sainik_subject_keys(new.section))[1];
      select least(200, greatest(5, coalesce(nullif((select s.value from public.mission_sainik_settings s where s.key = 'practice_q:' || subj), '')::integer, 25))) into quota;
      select count(*) into have from public.mission_sainik_questions q
        where q.series = 'practice' and q.test_no = new.test_no and q.section = new.section and q.deleted_at is null
          and q.uploaded_by is not distinct from case when tg_op = 'INSERT' then a.login_name else new.uploaded_by end and (tg_op = 'INSERT' or q.id <> new.id);
      if have >= quota then
        raise exception 'The practice set for PMT-% · % takes at most % questions from you.', lpad(new.test_no::text, 2, '0'), new.section, quota using errcode = '23514';
      end if;
    else
      raise exception 'Only the section''s setter can add questions to % · %.', case new.series when 'pre' then 'PMT-' || lpad(new.test_no::text, 2, '0') when 'practice' then 'Practice PMT-' || lpad(new.test_no::text, 2, '0') else 'Mock ' || new.test_no end, new.section using errcode = '42501';
    end if;
  end if;
  if tg_op = 'INSERT' then new.uploaded_by := a.login_name; end if;
  return new;
end $$;
