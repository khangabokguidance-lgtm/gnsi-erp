-- Transport and Library modules. Staff can read and add/change records; only an admin can delete. Safe to run more than once.
-- Students are tied in by GCC number (text, as in the other tables), so a row survives a student record being merged or re-created.

-- ── Transport
create table if not exists public.transport_routes (
  id           bigint generated always as identity primary key,
  name         text not null,
  start_point  text not null default '',
  end_point    text not null default '',
  stops        text not null default '',          -- one stop per line
  monthly_fee  numeric(10,2) not null default 0 check (monthly_fee >= 0),
  active       boolean not null default true,
  created_at   timestamptz not null default now()
);
create unique index if not exists transport_routes_name_uq on public.transport_routes (lower(name));

create table if not exists public.transport_vehicles (
  id                bigint generated always as identity primary key,
  reg_no            text not null,
  kind              text not null default 'Bus',
  capacity          int  not null check (capacity >= 1),
  driver_name       text not null default '',
  driver_phone      text not null default '',
  route_id          bigint references public.transport_routes(id) on delete set null,
  insurance_expiry  date,
  fitness_expiry    date,
  active            boolean not null default true,
  created_at        timestamptz not null default now()
);
create unique index if not exists transport_vehicles_reg_uq on public.transport_vehicles (upper(replace(reg_no, ' ', '')));

create table if not exists public.transport_assignments (
  id           bigint generated always as identity primary key,
  gcc_no       text not null,
  student_name text not null default '',
  route_id     bigint not null references public.transport_routes(id) on delete restrict,
  stop         text not null default '',
  monthly_fee  numeric(10,2) not null default 0 check (monthly_fee >= 0),
  start_date   date not null default current_date,
  end_date     date,
  status       text not null default 'Active' check (status in ('Active', 'Ended')),
  created_at   timestamptz not null default now()
);
-- a student rides one route at a time
create unique index if not exists transport_assignments_one_active on public.transport_assignments (gcc_no) where status = 'Active';
create index if not exists transport_assignments_route on public.transport_assignments (route_id, status);

-- ── Library
create table if not exists public.library_books (
  id            bigint generated always as identity primary key,
  accession_no  text not null,
  title         text not null,
  author        text not null default '',
  category      text not null default '',
  isbn          text not null default '',
  shelf         text not null default '',
  copies        int  not null default 1 check (copies >= 1),
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);
create unique index if not exists library_books_acc_uq on public.library_books (lower(accession_no));

create table if not exists public.library_issues (
  id            bigint generated always as identity primary key,
  book_id       bigint not null references public.library_books(id) on delete restrict,
  borrower_type text not null check (borrower_type in ('student', 'staff')),
  borrower_key  text not null,                    -- 'S' + GCC number, or 'T' + staff id
  borrower_name text not null default '',
  issued_on     date not null default current_date,
  due_on        date not null,
  returned_on   date,
  fine          numeric(10,2) not null default 0 check (fine >= 0),
  fine_paid     boolean not null default false,
  note          text not null default '',
  created_at    timestamptz not null default now()
);
-- the same person cannot hold two copies of one book at once
create unique index if not exists library_issues_one_open on public.library_issues (book_id, borrower_key) where returned_on is null;
create index if not exists library_issues_borrower on public.library_issues (borrower_key, returned_on);

-- ── Access: staff read and write, admin deletes
do $$
declare t text;
begin
  foreach t in array array['transport_routes','transport_vehicles','transport_assignments','library_books','library_issues'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.qbank_is_staff())', t || '_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.qbank_is_staff())', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.qbank_is_staff()) with check (public.qbank_is_staff())', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.qbank_is_admin())', t || '_delete', t);
  end loop;
end $$;
