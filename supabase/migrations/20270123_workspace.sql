-- Workspace (WPS-Office-style): folders, documents and the live-edit log for the Writer.
-- Who may use it: admins and the "Computer Staffs" role. Safe to run more than once.
create or replace function public.workspace_can_use()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.qbank_actor_role() in ('Admin','Administrator','Co-Admin','Computer Staffs'), false)
$$;

create table if not exists public.workspace_folders (
  id         uuid primary key default gen_random_uuid(),
  parent_id  uuid references public.workspace_folders (id) on delete cascade,
  name       text not null,
  created_by text,
  created_at timestamptz not null default now()
);
create table if not exists public.workspace_docs (
  id         uuid primary key default gen_random_uuid(),
  folder_id  uuid references public.workspace_folders (id) on delete set null,
  title      text not null default 'Untitled document',
  kind       text not null default 'doc',
  body_text  text not null default '',        -- plain text, for search
  created_by text,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists workspace_docs_folder_idx on public.workspace_docs (folder_id, updated_at desc);

-- Append-only log of Yjs updates (base64). A document's content = all its updates applied in order.
create table if not exists public.workspace_doc_updates (
  id         bigserial primary key,
  doc_id     uuid not null references public.workspace_docs (id) on delete cascade,
  client_id  text not null,
  data       text not null,
  created_at timestamptz not null default now()
);
create index if not exists workspace_doc_updates_doc_idx on public.workspace_doc_updates (doc_id, id);

alter table public.workspace_folders enable row level security;
alter table public.workspace_docs enable row level security;
alter table public.workspace_doc_updates enable row level security;
drop policy if exists workspace_folders_use on public.workspace_folders;
create policy workspace_folders_use on public.workspace_folders for all to authenticated using (public.workspace_can_use()) with check (public.workspace_can_use());
drop policy if exists workspace_docs_use on public.workspace_docs;
create policy workspace_docs_use on public.workspace_docs for all to authenticated using (public.workspace_can_use()) with check (public.workspace_can_use());
drop policy if exists workspace_doc_updates_use on public.workspace_doc_updates;
create policy workspace_doc_updates_use on public.workspace_doc_updates for all to authenticated using (public.workspace_can_use()) with check (public.workspace_can_use());

-- Live co-editing: send new updates to everyone who has the document open.
do $$ begin
  begin alter publication supabase_realtime add table public.workspace_doc_updates; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.workspace_docs; exception when duplicate_object then null; end;
end $$;
