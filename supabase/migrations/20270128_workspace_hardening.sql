-- Workspace hardening: the rules that matter are enforced HERE, not only on the screen.
--   * lock, watermark and recycle bin are columns only an admin can change (staff edits to them are ignored)
--   * a locked document accepts no new edits from staff
--   * the edit log can be added to by staff but never changed
--   * staff cannot move a document that is already in a folder, or rename/move a folder
--   * deleted documents go to a recycle bin (admin can restore or delete forever)
--   * every important action is written to an audit log only admins can read
--   * automatic versions are capped (newest 30 kept per document; named ones: newest 200)
-- Safe to run more than once. Needs 20270123–20270127 first.

alter table public.workspace_docs
  add column if not exists deleted_at timestamptz,
  add column if not exists deleted_by text,
  add column if not exists locked     boolean not null default false,
  add column if not exists wm_logo    boolean not null default true,
  add column if not exists wm_text    text    not null default '';

-- ---- audit log -------------------------------------------------------------------------------------------------------------------
create table if not exists public.workspace_audit (
  id         bigserial primary key,
  doc_id     uuid,
  doc_title  text,
  action     text not null,
  actor      text,
  actor_id   uuid default auth.uid(),
  detail     text not null default '',
  at         timestamptz not null default now()
);
create index if not exists workspace_audit_at_idx on public.workspace_audit (at desc);
alter table public.workspace_audit enable row level security;
drop policy if exists workspace_audit_read  on public.workspace_audit;
drop policy if exists workspace_audit_write on public.workspace_audit;
create policy workspace_audit_read  on public.workspace_audit for select to authenticated using (public.qbank_is_admin());
create policy workspace_audit_write on public.workspace_audit for insert to authenticated with check (public.workspace_can_use() and actor_id = auth.uid());
-- no update / delete policy: the log cannot be edited or erased from the app.

-- ---- documents: only admins may change lock / watermark / recycle bin / location -------------------------------------------------
create or replace function public.workspace_docs_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if not public.qbank_is_admin() then
      new.locked := false; new.wm_logo := true; new.wm_text := ''; new.deleted_at := null; new.deleted_by := null;
    end if;
    return new;
  end if;
  if not public.qbank_is_admin() then
    if old.locked then            -- a locked document cannot be changed at all by staff
      return old;
    end if;
    new.locked := old.locked; new.wm_logo := old.wm_logo; new.wm_text := old.wm_text;
    new.deleted_at := old.deleted_at; new.deleted_by := old.deleted_by;
    if old.folder_id is not null then new.folder_id := old.folder_id; end if;   -- staff can file a document once, not move it
  end if;
  return new;
end $$;
drop trigger if exists workspace_docs_guard_t on public.workspace_docs;
create trigger workspace_docs_guard_t before insert or update on public.workspace_docs for each row execute function public.workspace_docs_guard();

-- Server-side audit of the things staff must not be able to hide.
create or replace function public.workspace_docs_audit() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    insert into public.workspace_audit (doc_id, doc_title, action, actor, actor_id, detail) values (old.id, old.title, 'delete forever', old.updated_by, auth.uid(), '');
    return old;
  end if;
  if new.locked is distinct from old.locked then
    insert into public.workspace_audit (doc_id, doc_title, action, actor, actor_id) values (new.id, new.title, case when new.locked then 'lock' else 'unlock' end, new.updated_by, auth.uid());
  end if;
  if new.wm_logo is distinct from old.wm_logo or new.wm_text is distinct from old.wm_text then
    insert into public.workspace_audit (doc_id, doc_title, action, actor, actor_id, detail) values (new.id, new.title, 'watermark', new.updated_by, auth.uid(), 'logo ' || new.wm_logo::text || ', text "' || new.wm_text || '"');
  end if;
  if new.deleted_at is distinct from old.deleted_at then
    insert into public.workspace_audit (doc_id, doc_title, action, actor, actor_id) values (new.id, new.title, case when new.deleted_at is null then 'restore from bin' else 'move to bin' end, coalesce(new.deleted_by, new.updated_by), auth.uid());
  end if;
  if new.folder_id is distinct from old.folder_id then
    insert into public.workspace_audit (doc_id, doc_title, action, actor, actor_id) values (new.id, new.title, 'move', new.updated_by, auth.uid());
  end if;
  return new;
end $$;
drop trigger if exists workspace_docs_audit_t on public.workspace_docs;
create trigger workspace_docs_audit_t after update or delete on public.workspace_docs for each row execute function public.workspace_docs_audit();

-- Staff do not see deleted documents; admins do (recycle bin).
drop policy if exists workspace_docs_read on public.workspace_docs;
create policy workspace_docs_read on public.workspace_docs for select to authenticated using (public.workspace_can_use() and (deleted_at is null or public.qbank_is_admin()));

-- ---- folders: staff can add folders but not rename or move them ----------------------------------------------------------------
create or replace function public.workspace_folders_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.qbank_is_admin() then new.name := old.name; new.parent_id := old.parent_id; end if;
  return new;
end $$;
drop trigger if exists workspace_folders_guard_t on public.workspace_folders;
create trigger workspace_folders_guard_t before update on public.workspace_folders for each row execute function public.workspace_folders_guard();

-- ---- the edit log: add-only for staff, and nothing new on a locked document -----------------------------------------------------
drop policy if exists workspace_doc_updates_write on public.workspace_doc_updates;
drop policy if exists workspace_doc_updates_edit  on public.workspace_doc_updates;
create policy workspace_doc_updates_write on public.workspace_doc_updates for insert to authenticated
  with check (public.workspace_can_use() and (public.qbank_is_admin() or not exists (select 1 from public.workspace_docs d where d.id = doc_id and d.locked)));
create policy workspace_doc_updates_edit on public.workspace_doc_updates for update to authenticated
  using (public.qbank_is_admin()) with check (public.qbank_is_admin());

-- ---- versions: cap how many are kept -------------------------------------------------------------------------------------------
create or replace function public.workspace_versions_prune() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.auto then
    delete from public.workspace_doc_versions where doc_id = new.doc_id and auto
      and id not in (select id from public.workspace_doc_versions where doc_id = new.doc_id and auto order by id desc limit 30);
  else
    delete from public.workspace_doc_versions where doc_id = new.doc_id and not auto
      and id not in (select id from public.workspace_doc_versions where doc_id = new.doc_id and not auto order by id desc limit 200);
  end if;
  return null;
end $$;
drop trigger if exists workspace_versions_prune_t on public.workspace_doc_versions;
create trigger workspace_versions_prune_t after insert on public.workspace_doc_versions for each row execute function public.workspace_versions_prune();
