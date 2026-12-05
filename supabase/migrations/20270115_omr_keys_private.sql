-- 20270115_omr_keys_private.sql — the answer keys typed in the OMR tab are kept in an ADMIN-ONLY table.
-- Before: the key sat in omr_test_folders.key_text, which every logged-in staff member can read through the API, so a
-- teacher could fetch a test's key before the test day. Now admins' keys go to omr_test_keys (admins only); the folder
-- keeps a key only when a teacher typed it on or after the test day (no longer secret then). Safe to run more than once.
create table if not exists public.omr_test_keys (
  program text not null, kind text not null, test_no integer not null,
  key_text text not null default '', updated_by text, updated_at timestamptz not null default now(),
  primary key (program, kind, test_no)
);
alter table public.omr_test_keys enable row level security;
drop policy if exists omr_test_keys_admin on public.omr_test_keys;
create policy omr_test_keys_admin on public.omr_test_keys for all to authenticated
  using (public.qbank_is_admin()) with check (public.qbank_is_admin());
revoke all on public.omr_test_keys from anon;
grant select, insert, update, delete on public.omr_test_keys to authenticated;

-- move every key out of the folders (where all staff could read it)
do $$ begin
  if to_regclass('public.omr_test_folders') is not null then
    insert into public.omr_test_keys (program, kind, test_no, key_text, updated_by, updated_at)
    select program, kind, test_no, key_text, updated_by, updated_at from public.omr_test_folders where coalesce(key_text, '') <> ''
    on conflict (program, kind, test_no) do update set key_text = excluded.key_text, updated_by = excluded.updated_by, updated_at = excluded.updated_at;
    update public.omr_test_folders set key_text = '' where coalesce(key_text, '') <> '';
  end if;
end $$;

-- check
select count(*) as keys_kept_private from public.omr_test_keys;
