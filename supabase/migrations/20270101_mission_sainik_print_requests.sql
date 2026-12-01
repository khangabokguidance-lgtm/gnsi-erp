-- Mission Sainik → Study material: a teacher asks to print their own questions of one subject; an admin approves or denies.
-- An approval is good for the day it is given (valid_until). Staff can read requests and file their own (as 'pending');
-- only an admin can approve, deny or delete. Safe to re-run.

create table if not exists public.mission_sainik_print_requests (
  id            bigint generated always as identity primary key,
  requested_by  text not null,
  subject       text not null,
  note          text not null default '',
  status        text not null default 'pending' check (status in ('pending', 'approved', 'denied')),
  decided_by    text,
  decided_at    timestamptz,
  valid_until   date,
  prints        int not null default 0,
  created_at    timestamptz not null default now()
);
create index if not exists mission_sainik_print_requests_idx on public.mission_sainik_print_requests (status, created_at desc);

alter table public.mission_sainik_print_requests enable row level security;
drop policy if exists mission_sainik_print_requests_read on public.mission_sainik_print_requests;
create policy mission_sainik_print_requests_read on public.mission_sainik_print_requests for select to authenticated using (public.qbank_is_staff());
drop policy if exists mission_sainik_print_requests_insert on public.mission_sainik_print_requests;
create policy mission_sainik_print_requests_insert on public.mission_sainik_print_requests for insert to authenticated
  with check (public.qbank_is_staff() and status = 'pending' and decided_by is null and valid_until is null and prints = 0);
drop policy if exists mission_sainik_print_requests_decide on public.mission_sainik_print_requests;
create policy mission_sainik_print_requests_decide on public.mission_sainik_print_requests for update to authenticated
  using (public.qbank_is_admin()) with check (public.qbank_is_admin());
drop policy if exists mission_sainik_print_requests_delete on public.mission_sainik_print_requests;
create policy mission_sainik_print_requests_delete on public.mission_sainik_print_requests for delete to authenticated using (public.qbank_is_admin());

-- A teacher counts their own prints of an approved request (the only change a teacher may make).
create or replace function public.mission_sainik_print_used(req bigint) returns void
language sql security definer set search_path = public as $$
  update public.mission_sainik_print_requests set prints = prints + 1
  where id = req and status = 'approved' and valid_until >= (now() at time zone 'Asia/Kolkata')::date;
$$;
grant execute on function public.mission_sainik_print_used(bigint) to authenticated;
