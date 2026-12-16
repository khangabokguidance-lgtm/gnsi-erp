-- Workspace: a small preview (first blocks as plain text) kept with each document for its thumbnail. Safe to run more than once.
alter table public.workspace_docs add column if not exists thumb jsonb;
