-- Reception › Visitor Book + Course inquiry add-ons.
-- Safe to re-run. The app also works before this runs (insertResilient drops unknown columns),
-- but the new data is only stored once these columns exist.

alter table if exists public.reception_visitors
  add column if not exists visitor_relation text,
  add column if not exists visitor_count    integer,
  add column if not exists vehicle_no       text,
  add column if not exists student_id       text,
  add column if not exists student_name     text,
  add column if not exists enquiry_id       text,
  add column if not exists created_by       text;

alter table if exists public.reception_enquiries
  add column if not exists visitor_id           text,
  add column if not exists course_interest      text,
  add column if not exists batch_interest       text,
  add column if not exists hostel_preference    text,
  add column if not exists child_gender         text,
  add column if not exists child_dob            date,
  add column if not exists current_class        text,
  add column if not exists current_school       text,
  add column if not exists address              text,
  add column if not exists target_year          text,
  add column if not exists interest_level       text,
  add column if not exists counsellor           text,
  add column if not exists documents_given      text,
  add column if not exists quoted_admission_fee numeric,
  add column if not exists quoted_monthly_fee   numeric,
  add column if not exists quoted_annual_total  numeric;

notify pgrst, 'reload schema';
