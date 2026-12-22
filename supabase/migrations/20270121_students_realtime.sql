-- Live sync between devices: when one person changes a student (status, house, hostel type) or a hostel bed,
-- every open screen on every other device refreshes (see src/studentsSync.js).
-- Safe to run more than once.
do $$
declare t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['students', 'hostel_allocations'] loop
      if to_regclass('public.' || t) is not null
         and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end $$;
