-- Workspace: a new document made from a template carries the template id until the Writer fills it in. Safe to run more than once.
alter table public.workspace_docs add column if not exists template text;
