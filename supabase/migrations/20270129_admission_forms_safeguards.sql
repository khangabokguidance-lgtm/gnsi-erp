-- 20270129_admission_forms_safeguards.sql — Admissions → Form Collection: money safeguards and record keeping.
--   1. Edit history   : admission_form_audit — who added / changed / deleted a form, and exactly what changed
--                       (fee, pay mode, receipt, status, roll link, details). Written by a trigger, so it cannot be skipped
--                       from the app, and nobody can edit or delete a history row.
--   2. Repeated UTRs  : the same UPI transaction ID / bank reference cannot be used on two live forms of a session.
--                       (Cash receipt numbers are only warned about on screen: one book receipt may cover two children.)
--   3. Refunds        : refund_amount / refund_on / refund_reason on a cancelled form.
--   4. Reminder log   : admission_form_reminders — which parent was sent which WhatsApp reminder, by whom, when.
--   5. Documents      : private bucket 'admission-docs' for scans / photos of a form's attached papers.
-- Needs 20270118 (admission_forms, admission_forms_can_write) and 20270119 first. Safe to run more than once.

do $$
begin
  if to_regclass('public.admission_forms') is null then
    raise exception 'public.admission_forms is missing - run 20270118_admission_form_collection.sql first.';
  end if;
  if to_regprocedure('public.admission_forms_can_write()') is null then
    raise exception 'public.admission_forms_can_write() is missing - run 20270118_admission_form_collection.sql first.';
  end if;
end $$;

-- ── 3. Refund columns ─────────────────────────────────────────────────────────────────────────────────────
alter table public.admission_forms add column if not exists refund_amount numeric;
alter table public.admission_forms add column if not exists refund_on     date;
alter table public.admission_forms add column if not exists refund_reason text;
do $$ begin
  alter table public.admission_forms add constraint admission_forms_refund_ok check (refund_amount is null or refund_amount >= 0);
exception when duplicate_object then null; end $$;

-- ── 1. Edit history ───────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.admission_form_audit (
  id           bigint generated always as identity primary key,
  form_id      bigint,
  session      text,
  form_no      text,
  student_name text,
  action       text not null,            -- insert | update | delete
  changes      jsonb,                    -- { "fee_paid": [old, new], "details.father_name": [old, new], ... }
  actor        text,
  at           timestamptz not null default now()
);
create index if not exists admission_form_audit_form_idx on public.admission_form_audit (form_id, at desc);

create or replace function public.admission_forms_actor() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select pu.name::text from public.portal_users pu
      where auth.uid() is not null
        and regexp_replace(lower(trim(pu.username)), '[^a-z0-9._-]', '_', 'g') || '.staff@guidancekhangabok.in'
            = lower(coalesce(auth.jwt() ->> 'email', '')) limit 1),
    nullif(auth.jwt() ->> 'email', ''),
    'system')
$$;
revoke all on function public.admission_forms_actor() from public;
grant execute on function public.admission_forms_actor() to authenticated;

create or replace function public.admission_forms_audit_fn() returns trigger
language plpgsql security definer set search_path = public as $$
declare o jsonb; n jsonb; k text; ch jsonb := '{}'::jsonb; od jsonb; nd jsonb; dk text;
begin
  if tg_op = 'INSERT' then
    insert into public.admission_form_audit (form_id, session, form_no, student_name, action, changes, actor)
    values (new.id, new.session, new.form_no, new.student_name, 'insert',
            jsonb_build_object('course', new.course, 'status', new.status, 'fee_paid', new.fee_paid, 'pay_mode', new.pay_mode, 'receipt_no', new.receipt_no),
            public.admission_forms_actor());
    return new;
  elsif tg_op = 'DELETE' then
    insert into public.admission_form_audit (form_id, session, form_no, student_name, action, changes, actor)
    values (old.id, old.session, old.form_no, old.student_name, 'delete',
            jsonb_build_object('course', old.course, 'status', old.status, 'fee_paid', old.fee_paid, 'pay_mode', old.pay_mode, 'receipt_no', old.receipt_no),
            public.admission_forms_actor());
    return old;
  end if;
  o := to_jsonb(old); n := to_jsonb(new);
  for k in select jsonb_object_keys(n) loop
    if k in ('id', 'created_at', 'updated_at') then continue; end if;
    if k = 'details' then
      od := coalesce(o -> 'details', '{}'::jsonb); nd := coalesce(n -> 'details', '{}'::jsonb);
      if jsonb_typeof(od) <> 'object' then od := '{}'::jsonb; end if;
      if jsonb_typeof(nd) <> 'object' then nd := '{}'::jsonb; end if;
      for dk in select jsonb_object_keys(od || nd) loop
        if (od -> dk) is distinct from (nd -> dk) then
          ch := ch || jsonb_build_object('details.' || dk, jsonb_build_array(od -> dk, nd -> dk));
        end if;
      end loop;
    elsif (o -> k) is distinct from (n -> k) then
      ch := ch || jsonb_build_object(k, jsonb_build_array(o -> k, n -> k));
    end if;
  end loop;
  if ch <> '{}'::jsonb then
    insert into public.admission_form_audit (form_id, session, form_no, student_name, action, changes, actor)
    values (new.id, new.session, new.form_no, new.student_name, 'update', ch, public.admission_forms_actor());
  end if;
  return new;
end $$;

drop trigger if exists admission_forms_audit on public.admission_forms;
create trigger admission_forms_audit after insert or update or delete on public.admission_forms
  for each row execute function public.admission_forms_audit_fn();

alter table public.admission_form_audit enable row level security;
drop policy if exists admission_form_audit_read on public.admission_form_audit;
create policy admission_form_audit_read on public.admission_form_audit for select to authenticated
  using (public.admission_forms_can_write() or public.qbank_is_admin());
revoke all on public.admission_form_audit from anon, authenticated;
grant select on public.admission_form_audit to authenticated;      -- no insert / update / delete grant: history is trigger-written only

-- ── 2. The same UTR / bank reference cannot repeat on live forms ─────────────────────────────────────────
do $$
begin
  create unique index if not exists admission_forms_utr_unique on public.admission_forms (session, lower(btrim(receipt_no)))
    where receipt_no is not null and btrim(receipt_no) <> '' and status <> 'Cancelled' and pay_mode in ('UPI', 'Bank');
exception when unique_violation then
  raise notice 'admission_forms_utr_unique NOT created: some UPI / Bank references are already on two live forms. Find them with the query at the bottom of this file, correct or cancel the extra form, then run this file again.';
end $$;

-- ── 4. Reminder log ───────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.admission_form_reminders (
  id       bigint generated always as identity primary key,
  form_id  bigint not null,
  form_no  text,
  kind     text not null,                -- not_back | received | reminder
  sent_by  text default public.admission_forms_actor(),   -- filled by the database, never typed by the page
  sent_at  timestamptz not null default now()
);
create index if not exists admission_form_reminders_form_idx on public.admission_form_reminders (form_id, kind, sent_at desc);
alter table public.admission_form_reminders enable row level security;
drop policy if exists admission_form_reminders_read on public.admission_form_reminders;
drop policy if exists admission_form_reminders_add  on public.admission_form_reminders;
create policy admission_form_reminders_read on public.admission_form_reminders for select to authenticated using (public.qbank_is_staff());
create policy admission_form_reminders_add  on public.admission_form_reminders for insert to authenticated
  with check (public.admission_forms_can_write() and sent_by is not distinct from public.admission_forms_actor());
revoke all on public.admission_form_reminders from anon, authenticated;
grant select, insert on public.admission_form_reminders to authenticated;

-- ── 5. Documents bucket (private; shown through short-lived signed links) ─────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('admission-docs', 'admission-docs', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
drop policy if exists admission_docs_select on storage.objects;
drop policy if exists admission_docs_insert on storage.objects;
drop policy if exists admission_docs_update on storage.objects;
drop policy if exists admission_docs_delete on storage.objects;
create policy admission_docs_select on storage.objects for select to authenticated
  using (bucket_id = 'admission-docs' and public.qbank_is_staff());
create policy admission_docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'admission-docs' and public.admission_forms_can_write());
create policy admission_docs_update on storage.objects for update to authenticated
  using (bucket_id = 'admission-docs' and public.admission_forms_can_write()) with check (bucket_id = 'admission-docs' and public.admission_forms_can_write());
create policy admission_docs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'admission-docs' and public.admission_forms_can_write());

notify pgrst, 'reload schema';

-- ── checks (read-only) ───────────────────────────────────────────────────────────────────────────────────
-- a) should return 3 rows:
select tablename from pg_tables where schemaname = 'public' and tablename in ('admission_form_audit', 'admission_form_reminders', 'admission_forms') order by 1;
-- b) should list the audit trigger:
select tgname from pg_trigger where tgrelid = 'public.admission_forms'::regclass and tgname = 'admission_forms_audit';
-- c) UPI / Bank references already on more than one live form (must be empty before the unique index can exist):
select session, lower(btrim(receipt_no)) as reference, count(*) as forms, string_agg(form_no, ', ') as form_nos
  from public.admission_forms
 where receipt_no is not null and btrim(receipt_no) <> '' and status <> 'Cancelled' and pay_mode in ('UPI', 'Bank')
 group by 1, 2 having count(*) > 1;
