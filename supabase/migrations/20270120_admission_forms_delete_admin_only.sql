-- 20270120_admission_forms_delete_admin_only.sql — only a TRUE admin (role Admin, Administrator or Co-Admin) may delete an
-- admission form. Until now the delete rule used public.qbank_is_admin(), which also lets Computer Staffs and the
-- Mission Sainik delegates (Johnson, Sumanta) in. Viewing, adding and editing forms are unchanged: the form editors
-- (Jemsh, Ranbir, Praveen) and admins keep those. Safe to run more than once.

create or replace function public.admission_forms_is_true_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.qbank_actor_role() in ('Admin', 'Administrator', 'Co-Admin'), false)
$$;
revoke all on function public.admission_forms_is_true_admin() from public;
grant execute on function public.admission_forms_is_true_admin() to authenticated;

drop policy if exists admission_forms_delete on public.admission_forms;
create policy admission_forms_delete on public.admission_forms for delete to authenticated
  using (public.admission_forms_is_true_admin());

-- check: should show the new rule
select polname, pg_get_expr(polqual, polrelid) as rule
  from pg_policy where polrelid = 'public.admission_forms'::regclass and polcmd = 'd';
