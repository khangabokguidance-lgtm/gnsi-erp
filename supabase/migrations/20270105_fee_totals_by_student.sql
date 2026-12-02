-- Fee totals per student, computed in the database.
--
-- Why: Fees, Students and the dashboard each download every payment row of adm_fee_collections, adm_flat_fees and
-- adm_course_fees (1,000 rows a page, thousands of pages over a day) only to add them up in the browser. This returns one
-- small row per student instead. The app does not call it yet; run this first, then switch the screens over.
--
-- The same three tables and filters the screens use today:
--   adm_fee_collections : reverted = false
--   adm_flat_fees       : paid = true and reverted = false
--   adm_course_fees     : reverted = false
--
-- SECURITY INVOKER (the default): the caller's own row-level-security still applies, so a session that cannot read the fee
-- tables gets no rows, exactly as with a direct select. Nothing is opened to the public website (anon).
-- Safe to run more than once.

create or replace function public.fee_totals_by_student(p_gccs text[] default null)
returns table (
  adm_app_id    text,
  collections   numeric,   -- adm_fee_collections.amount_paid
  flat_fees     numeric,   -- adm_flat_fees.amount
  course_fees   numeric,   -- adm_course_fees.amount_paid
  total_paid    numeric,   -- the three added together
  payments      bigint,    -- number of payment rows counted
  last_paid     text       -- latest pay_date (ISO text, sorts correctly)
)
language sql
stable
as $$
  with rows_all as (
    select c.adm_app_id::text as gcc, coalesce(c.amount_paid, 0)::numeric as amt, 'c'::text as src, c.pay_date::text as pay_date
      from public.adm_fee_collections c
     where c.reverted = false
       and (p_gccs is null or c.adm_app_id::text = any (p_gccs))
    union all
    select f.adm_app_id::text, coalesce(f.amount, 0)::numeric, 'f', f.pay_date::text
      from public.adm_flat_fees f
     where f.paid = true and f.reverted = false
       and (p_gccs is null or f.adm_app_id::text = any (p_gccs))
    union all
    select k.adm_app_id::text, coalesce(k.amount_paid, 0)::numeric, 'k', k.pay_date::text
      from public.adm_course_fees k
     where k.reverted = false
       and (p_gccs is null or k.adm_app_id::text = any (p_gccs))
  )
  select gcc,
         coalesce(sum(amt) filter (where src = 'c'), 0),
         coalesce(sum(amt) filter (where src = 'f'), 0),
         coalesce(sum(amt) filter (where src = 'k'), 0),
         coalesce(sum(amt), 0),
         count(*),
         max(pay_date)
    from rows_all
   where gcc is not null
   group by gcc
$$;

revoke all on function public.fee_totals_by_student(text[]) from public, anon;
grant execute on function public.fee_totals_by_student(text[]) to authenticated;

-- Use from the app:
--   const { data } = await supabase.rpc('fee_totals_by_student')                         // every student
--   const { data } = await supabase.rpc('fee_totals_by_student', { p_gccs: ['1001','1002'] })   // some students
