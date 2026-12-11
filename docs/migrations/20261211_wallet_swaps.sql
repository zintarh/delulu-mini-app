-- Swap sheet usage (Rewards → Swap). One row per sheet open, confirmed swap,
-- or failed swap. Swaps are only stored after the server checks the receipt
-- (sent by this wallet to the Uniswap router, succeeded). Service role only.
create table if not exists public.wallet_swap_events (
  id bigserial primary key,
  wallet text not null,
  kind text not null check (kind in ('open', 'swap', 'fail')),
  from_token text,
  to_token text,
  amount_in numeric,
  amount_out numeric,
  tx_hash text,
  error text,
  created_at timestamptz not null default now()
);
create unique index if not exists wallet_swap_events_tx_idx on public.wallet_swap_events (tx_hash) where tx_hash is not null;
create index if not exists wallet_swap_events_time_idx on public.wallet_swap_events (created_at);
create index if not exists wallet_swap_events_wallet_idx on public.wallet_swap_events (wallet);

alter table public.wallet_swap_events enable row level security;
