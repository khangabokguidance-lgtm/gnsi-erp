-- 20270602_admission_forms_followups_history.sql — Admissions → Form Collection upgrades.
--   admission_form_followups  one row per phone call / note about a form that was taken but not brought back
--   admission_form_history    who changed what on a form, and when (written by a trigger, so every change is kept,
--                             whichever screen made it)
-- Staff-only, like admission_forms: any staff can read; admins and the Form Collection editors write follow-ups;
-- nobody writes history by hand. Photos taken for a form go to the private 'gnsi' bucket under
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

-- ── Change history ──────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.admission_form_history (
  id          bigint generated always as identity primary key,
  form_id     bigint not null,             -- kept after a delete, so the delete itself stays on record
  form_no     text,
  session     text,
  action      text not null,               -- insert | update | delete
  changes     jsonb,                       -- { field: [old, new] } (insert: [null, new]; delete: [old, null])
  changed_by  text,
  changed_at  timestamptz not null default now()
);
create index if not exists admission_form_history_form_idx on public.admission_form_history (form_id, changed_at desc);

alter table public.admission_form_history enable row level security;
drop policy if exists admission_form_history_read on public.admission_form_history;
create policy admission_form_history_read on public.admission_form_history for select to authenticated using (public.qbank_is_staff());
revoke all on public.admission_form_history from anon;
revoke insert, update, delete on public.admission_form_history from authenticated;
grant select on public.admission_form_history to authenticated;

-- The portal name of the signed-in staff member (same e-mail rule as admission_forms_can_write), else the e-mail.
create or replace function public.admission_forms_actor()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select coalesce(nullif(trim(pu.name), ''), pu.username)
       from public.portal_users pu
      where regexp_replace(lower(trim(pu.username)), '[^a-z0-9._-]', '_', 'g') || '.staff@guidancekhangabok.in'
            = lower(coalesce(auth.jwt() ->> 'email', ''))
      limit 1),
    nullif(auth.jwt() ->> 'email', ''),
    'system')
$$;
revoke all on function public.admission_forms_actor() from public;
grant execute on function public.admission_forms_actor() to authenticated;

create or replace function public.admission_forms_log()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  o jsonb := case when tg_op = 'INSERT' then '{}'::jsonb else to_jsonb(old) end;
  n jsonb := case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end;
  diff jsonb := '{}'::jsonb;
  k text;
begin
  for k in select distinct key from (select jsonb_object_keys(o) as key union select jsonb_object_keys(n)) keys loop
    if k in ('updated_at', 'created_at', 'id') then continue; end if;
    if (o -> k) is distinct from (n -> k) then
      diff := diff || jsonb_build_object(k, jsonb_build_array(o -> k, n -> k));
    end if;
  end loop;
  if tg_op = 'UPDATE' and diff = '{}'::jsonb then return new; end if;
  insert into public.admission_form_history (form_id, form_no, session, action, changes, changed_by)
  values (coalesce((n ->> 'id')::bigint, (o ->> 'id')::bigint), coalesce(n ->> 'form_no', o ->> 'form_no'),
          coalesce(n ->> 'session', o ->> 'session'), lower(tg_op), diff, public.admission_forms_actor());
  return case when tg_op = 'DELETE' then old else new end;
end
$$;
revoke all on function public.admission_forms_log() from public;

drop trigger if exists admission_forms_log on public.admission_forms;
create trigger admission_forms_log after insert or update or delete on public.admission_forms
  for each row execute function public.admission_forms_log();

notify pgrst, 'reload schema';

-- check: should return two rows
select tablename from pg_tables where schemaname = 'public' and tablename in ('admission_form_followups', 'admission_form_history');
