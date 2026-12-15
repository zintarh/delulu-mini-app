-- Public bank details form (/bank-details). Anyone can submit, no sign-in.
-- The public list (/bank-details/entries) reads masked fields through the API
-- only; full rows are for the admin dashboard. Service role only (RLS on, no
-- policies), like every other table here.
--
-- Safe to run more than once.

create table if not exists public.bank_details (
  id             uuid        primary key default gen_random_uuid(),
  full_name      text        not null check (char_length(full_name) between 3 and 80),
  address        text        not null check (char_length(address) between 10 and 200),
  account_number text        not null check (account_number ~ '^[0-9]{10}$'),
  bank           text        not null,
  account_name   text        not null check (char_length(account_name) between 3 and 80),
  ip_subnet      text,
  created_at     timestamptz not null default now()
);

-- One entry per bank account (the same number at another bank is a different account).
create unique index if not exists bank_details_account_uq on public.bank_details (bank, account_number);
create index if not exists bank_details_created_idx on public.bank_details (created_at desc);
create index if not exists bank_details_subnet_idx on public.bank_details (ip_subnet, created_at);

alter table public.bank_details enable row level security;
