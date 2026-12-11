-- 20270119_admission_forms_details.sql — Form Collection: keep every detail of the paper
-- Entrance Test Application Form 2027-28 (date of birth, gender, category, IDP, parents and
-- occupations, guardian, WhatsApp / other mobile, address, academic record, how they heard of GNSI,
-- declaration, documents attached, verified by). Aadhaar: only the last 4 digits are stored.
-- Staff-only, like the rest of admission_forms (same RLS). Safe to run more than once.
alter table public.admission_forms add column if not exists details jsonb;
notify pgrst, 'reload schema';
