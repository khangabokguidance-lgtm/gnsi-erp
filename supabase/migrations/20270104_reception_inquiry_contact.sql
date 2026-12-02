-- Reception › Course inquiry: a second contact number (WhatsApp / other) on the enquiry.
-- Safe to re-run. Until it runs, the number is kept in the remarks ("Other no.: …").
alter table if exists public.reception_enquiries
  add column if not exists alt_phone text;

notify pgrst, 'reload schema';
