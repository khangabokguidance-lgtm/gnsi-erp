-- Mission Sainik delegates: staff who help the admin without holding the Admin role.
-- Run AFTER 20260925_qbank_rls.sql and the other Mission Sainik migrations. Safe to re-run.
-- Role 'Computer Staffs' is also treated as admin here.
-- NOTE: Mission Sainik's admin checks all call public.qbank_is_admin(), which the question bank also uses,
--       so delegates also pass that check for question-bank admin-only writes (e.g. delete).

create table if not exists public.mission_sainik_delegates (
  staff_profile_id bigint primary key,
  note text, added_at timestamptz not null default now()
);
alter table public.mission_sainik_delegates enable row level security;
drop policy if exists mission_sainik_delegates_read on public.mission_sainik_delegates;
create policy mission_sainik_delegates_read on public.mission_sainik_delegates for select to authenticated using (public.qbank_is_staff());
-- no write policy: change the list from the SQL editor only

insert into public.mission_sainik_delegates (staff_profile_id, note) values
  (11, 'Ningthoujam Johnson Singh'),
  (17, 'Moirangthem Sumanta Singh')
on conflict (staff_profile_id) do nothing;

create or replace function public.qbank_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.qbank_actor_role() in ('Admin', 'Administrator', 'Co-Admin', 'Computer Staffs'), false)
      or exists (
        select 1
        from public.portal_users pu
        join public.mission_sainik_delegates d on d.staff_profile_id = pu.staff_profile_id
        where auth.uid() is not null
          and regexp_replace(lower(trim(pu.username)), '[^a-z0-9._-]', '_', 'g')
              || '.staff@guidancekhangabok.in'
              = lower(coalesce(auth.jwt() ->> 'email', ''))
      )
$$;
grant execute on function public.qbank_is_admin() to anon, authenticated;
