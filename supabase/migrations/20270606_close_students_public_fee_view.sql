-- Applied to the live database.
-- The fee lookup uses public_student_by_gcc(), so nothing needs to list students.
revoke all on public.students_public_fee_view from public, anon, authenticated;
