-- The school-wide fee dues for the admin dashboard / J.A.R.V.I.S., worked out once and kept for a few hours.
--
-- Why: the dashboard re-ran the whole dues calculation (all students + every payment row of the three fee tables) on each
-- visit. Now one admin's browser calculates it with the same fee engine as before (rates x months owed - payments), stores
-- the small result here, and every other visit reads this one row until it is 6 hours old. No fee rule is copied into SQL.
--
-- The result lists the biggest defaulters by name, so it is kept in its own table that only an admin role can read or write
-- (not in system_settings, which every signed-in staff account can read). Safe to run more than once.

create table if not exists public.fee_dues_snapshot (
  id          integer primary key default 1 check (id = 1),   -- exactly one row
  computed_at timestamptz,                                    -- when the figures were worked out
  claimed_at  timestamptz,                                    -- an admin computer is recalculating now (stops two doing it at once)
  snapshot    jsonb                                           -- { total, count, of, partial, aging, top }
);

alter table public.fee_dues_snapshot enable row level security;

drop policy if exists fee_dues_snapshot_admin_all on public.fee_dues_snapshot;
create policy fee_dues_snapshot_admin_all on public.fee_dues_snapshot
  for all to authenticated
  using (public.qbank_actor_role() in ('Admin', 'Administrator', 'Co-Admin'))
  with check (public.qbank_actor_role() in ('Admin', 'Administrator', 'Co-Admin'));

revoke all on public.fee_dues_snapshot from public, anon;
grant select, insert, update on public.fee_dues_snapshot to authenticated;   -- row-level security above limits this to admin roles
