-- Reception › Enquiry: the child is often not yet a student (and the form's
-- "Link to student" is optional), so student_name must be allowed to be empty.
-- Safe to re-run.
alter table if exists public.reception_enquiries
  alter column student_name drop not null;

notify pgrst, 'reload schema';
