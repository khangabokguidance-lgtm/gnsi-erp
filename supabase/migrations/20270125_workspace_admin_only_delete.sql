-- Workspace: staff (Computer Staffs) can read, create and edit; only admins may delete documents, folders and the edit log. Safe to run more than once.
do $$ declare t text; begin
  foreach t in array array['workspace_folders','workspace_docs','workspace_doc_updates'] loop
    execute format('drop policy if exists %I on public.%I', t || '_use', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_write', t);
    execute format('drop policy if exists %I on public.%I', t || '_edit', t);
    execute format('drop policy if exists %I on public.%I', t || '_del', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.workspace_can_use())', t || '_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.workspace_can_use())', t || '_write', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.workspace_can_use()) with check (public.workspace_can_use())', t || '_edit', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.qbank_is_admin())', t || '_del', t);
  end loop;
end $$;
