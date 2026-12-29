-- Applied to the live database.
-- Close public and non-staff access to ledger copies, the password table and student/staff records.
-- After it runs: linked staff (is_staff()) and the server's service key; parents keep their own mismatch rows.
begin;

drop policy if exists "je_select" on public.journal_entries;
drop policy if exists "jl_select" on public.journal_lines;
drop policy if exists "gnsi_ro_anon_all" on public.gnsi_staff_credentials;
drop policy if exists "anon_all (staff)" on public.gnsi_staff_credentials;
drop policy if exists "gnsi_ro_temp_public_all" on public.admissions;
drop policy if exists "gnsi_ro_temp_public_all" on public.discipline_records;
drop policy if exists "gnsi_ro_temp_public_all" on public.student_mismatch_log;
drop policy if exists "student_mismatch_log_staff_all" on public.student_mismatch_log;
drop policy if exists "gnsi_ro_temp_public_all" on public.doubt_sessions;
drop policy if exists "gnsi_ro_temp_public_all" on public.course_enrollments;
drop policy if exists "gnsi_ro_temp_public_all" on public.hostel_allocations;
drop policy if exists "gnsi_ro_Allow all for authenticated users" on public.hostel_allocations;
drop policy if exists "public read hostel_allotments" on public.hostel_allocations;
drop policy if exists "public read hostel_allotments (staff)" on public.hostel_allocations;
drop policy if exists "public insert hostel_allotments (staff)" on public.hostel_allocations;
drop policy if exists "public update hostel_allotments (staff)" on public.hostel_allocations;
drop policy if exists "public delete hostel_allotments (staff)" on public.hostel_allocations;
drop policy if exists "geo_select_all" on public.staff_geo_attendance;
drop policy if exists "gnsi_ro_allow_all" on public.staff_geo_attendance;
drop policy if exists "trail_select_own" on public.attendance_location_trail;

-- views that read with their owner's rights, skipping the row rules
alter view public.trial_balance set (security_invoker = true);
revoke all on public.trial_balance from anon;
alter view public.balance_sheet set (security_invoker = true);
revoke all on public.balance_sheet from anon;
alter view public.monthly_late_summary set (security_invoker = true);
revoke all on public.monthly_late_summary from anon;
alter view public.vw_students_missing_admission set (security_invoker = true);
revoke all on public.vw_students_missing_admission from anon;

commit;
