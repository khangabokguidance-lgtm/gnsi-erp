-- Fee summary for the admin dashboard, computed in the database.
--
-- Why: the dashboard downloaded every row of adm_flat_fees and adm_course_fees (1,000 rows a page) at each login, only to add
-- them up. The dashboard needs just: the flat-fee total, the part with status 'Paid', a flat-fee total per month, and the
-- course-fee total. This returns those sums in one small answer. The app falls back to downloading the rows if this function
-- is not installed, so it is safe to run at any time. Safe to run more than once.
--
-- Same filters the dashboard used:
--   adm_flat_fees   : paid = true and reverted = false
--   adm_course_fees : reverted = false
--
-- SECURITY INVOKER (the default): the caller's own row-level security still applies; the public website (anon) cannot run it.

create or replace function public.fee_dashboard_summary()
returns jsonb
language sql
stable
as $$
  select jsonb_build_object(
    -- one entry per (year, month, status) with the summed amount; the app adds these up and builds the monthly trend
    'flat', coalesce((
      select jsonb_agg(jsonb_build_object('year', g.yr, 'month', g.mo, 'status', g.st, 'amount', g.amt))
        from (
          select f.year::text as yr, f.month::text as mo, f.status::text as st, sum(coalesce(f.amount, 0)) as amt
            from public.adm_flat_fees f
           where f.paid = true and f.reverted = false
           group by f.year::text, f.month::text, f.status::text
        ) g
    ), '[]'::jsonb),
    'course_total', coalesce((
      select sum(coalesce(k.amount_paid, 0)) from public.adm_course_fees k where k.reverted = false
    ), 0)
  )
$$;

revoke all on function public.fee_dashboard_summary() from public, anon;
grant execute on function public.fee_dashboard_summary() to authenticated;

-- Use from the app:  const { data } = await supabase.rpc('fee_dashboard_summary')
--   data = { flat: [{ year, month, status, amount }, ...], course_total: 123456 }
