-- Bank details form (16 Dec 2026): wallet address + Delulu username instead
-- of a home address. Old rows keep their address; new rows leave it empty.
-- Until this runs, the API stores "0x… @username" in address and the admin
-- view splits it back out. Safe to run more than once.

alter table public.bank_details
  add column if not exists username       text check (username ~ '^[A-Za-z0-9_.]{2,30}$'),
  add column if not exists wallet_address text check (wallet_address ~ '^0x[0-9a-f]{40}$');

alter table public.bank_details alter column address drop not null;
alter table public.bank_details drop constraint if exists bank_details_address_check;

create index if not exists bank_details_wallet_idx on public.bank_details (wallet_address);

-- Self-service update (an entry sent before the wallet field can add its
-- wallet and username once): when that happened.
alter table public.bank_details add column if not exists updated_at timestamptz;
