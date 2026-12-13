-- Lets the staff notification bell hear about new notices instantly (Supabase Realtime).
-- Row-level security still decides who receives each change. Safe to run again.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notices'
  ) then
    alter publication supabase_realtime add table public.notices;
  end if;
end $$;
