-- The Notice Board and the Notice Maker save these columns; add any the table is missing (safe to run again).
alter table public.notices
  add column if not exists attachment_url text,
  add column if not exists created_by text,
  add column if not exists template_name text,
  add column if not exists audience text not null default 'All',
  add column if not exists priority text not null default 'Normal',
  add column if not exists class_target text,
  add column if not exists pinned boolean not null default false,
  add column if not exists is_public boolean not null default false,
  add column if not exists status text not null default 'Published',
  add column if not exists description text,
  add column if not exists publish_date date,
  add column if not exists expiry_date date;

-- make the API pick the new columns up straight away
notify pgrst, 'reload schema';
