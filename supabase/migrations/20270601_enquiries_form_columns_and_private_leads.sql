-- 1. The website enquiry / scholarship / grievance forms insert class_grade, course, message, replied, replied_at into
--    public.enquiries, but the table lacked them, so every submission failed (0 rows ever). Add them. Safe to re-run.
alter table public.enquiries add column if not exists class_grade text;
alter table public.enquiries add column if not exists course text;
alter table public.enquiries add column if not exists message text;
alter table public.enquiries add column if not exists replied boolean not null default false;
alter table public.enquiries add column if not exists replied_at timestamptz;

-- 2. Reception leads (names + phone numbers) were readable by anyone with the public key. Staff keep full access
--    (gnsi_staff_all and the "(staff)" policies); the website keeps insert-only (reception_enquiries_anon_website_insert).
drop policy if exists "public read reception_enquiries" on public.reception_enquiries;
drop policy if exists "gnsi_ro_allow_all_reception_enquiries" on public.reception_enquiries;
