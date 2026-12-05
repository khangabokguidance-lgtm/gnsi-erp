-- 20270111_storage_stop_public_listing.sql
-- Public buckets serve each file by its public link WITHOUT any storage policy. A SELECT policy for anon/public on
-- storage.objects adds something else: anyone with the website's public key can LIST and download every file in the
-- bucket (e.g. all construction bills in cm-attachments, all study material PDFs). The portal never lists these buckets
-- (it stores and opens each file's link), so listing is limited to logged-in staff. Every existing link keeps working.
--
-- Run in the Supabase SQL editor. Safe to run more than once. Uploads, updates and deletes are not touched.

do $$
declare
  r record;
  buckets text[] := array['app', 'cbt-practice', 'cm-attachments', 'gnsi-public', 'store-images',
                          'study-materials-foundation', 'study-materials-navodaya', 'study-materials-sainik', 'study-materials-rms'];
begin
  for r in
    select policyname, qual from pg_policies
    where schemaname = 'storage' and tablename = 'objects' and cmd = 'SELECT'
      and ('anon' = any(roles) or 'public' = any(roles))
  loop
    -- only policies that open one of the public buckets above, and nothing else
    if exists (select 1 from unnest(buckets) b where r.qual like '%''' || b || '''%')
       and not exists (select 1 from regexp_matches(r.qual, 'bucket_id\s*=\s*''([^'']+)''', 'g') m where not (m[1] = any(buckets))) then
      execute format('drop policy %I on storage.objects', r.policyname);
      raise notice 'dropped public listing policy %', r.policyname;
    end if;
  end loop;
end $$;

drop policy if exists public_buckets_staff_list on storage.objects;
create policy public_buckets_staff_list on storage.objects for select to authenticated
  using (bucket_id = any (array['app', 'cbt-practice', 'cm-attachments', 'gnsi-public', 'store-images',
                                'study-materials-foundation', 'study-materials-navodaya', 'study-materials-sainik', 'study-materials-rms'])
         and public.qbank_is_staff());

-- Check: should return no rows.
-- select policyname, roles, qual from pg_policies where schemaname = 'storage' and tablename = 'objects' and cmd = 'SELECT' and ('anon' = any(roles) or 'public' = any(roles));
