-- Parent phone-OTP login: state of the one-time codes. Only the server (service role) touches this table — row-level security is on
-- and there are no policies, so the browser can neither read nor write it. Only a scrambled copy of each code is stored.
-- Safe to run more than once.
create table if not exists public.parent_otps (
  phone_key    text primary key,                 -- last 10 digits of the guardian's number
  code_hash    text,
  expires_at   timestamptz,
  attempts     int  not null default 0,
  sends        int  not null default 0,          -- codes sent in the current hour
  window_start timestamptz,
  last_sent_at timestamptz,
  updated_at   timestamptz not null default now()
);
alter table public.parent_otps enable row level security;
revoke all on public.parent_otps from anon, authenticated;
