-- Workspace: version history (named and automatic snapshots of a document). Staff can create and read; only admins can delete. Safe to run more than once.
create table if not exists public.workspace_doc_versions (
  id         bigserial primary key,
  doc_id     uuid not null references public.workspace_docs (id) on delete cascade,
  label      text not null default '',
  auto       boolean not null default false,
  author     text,
  words      integer not null default 0,
  content    jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists workspace_doc_versions_doc_idx on public.workspace_doc_versions (doc_id, id desc);
alter table public.workspace_doc_versions enable row level security;
drop policy if exists workspace_doc_versions_read on public.workspace_doc_versions;
drop policy if exists workspace_doc_versions_write on public.workspace_doc_versions;
drop policy if exists workspace_doc_versions_del on public.workspace_doc_versions;
create policy workspace_doc_versions_read  on public.workspace_doc_versions for select to authenticated using (public.workspace_can_use());
create policy workspace_doc_versions_write on public.workspace_doc_versions for insert to authenticated with check (public.workspace_can_use());
create policy workspace_doc_versions_del   on public.workspace_doc_versions for delete to authenticated using (public.qbank_is_admin());
