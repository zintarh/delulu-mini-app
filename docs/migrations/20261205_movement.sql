-- G$ Movement Week. One row per confirmed boost or tip. The score is computed
-- when the board is read (lib/movement/score.ts), so a later rule change does
-- not require rewriting rows. Service role only.
create table if not exists public.movement_actions (
  kind text not null check (kind in ('boost', 'tip')),
  wallet text not null,
  counterparty text,
  amount numeric not null,
  tx_hash text not null,
  log_index integer not null,
  block_time timestamptz not null,
  primary key (kind, tx_hash, log_index)
);
create index if not exists movement_actions_time_idx on public.movement_actions (block_time);

create table if not exists public.movement_cursor (
  id integer primary key,
  last_block bigint not null,
  updated_at timestamptz not null default now()
);

alter table public.movement_actions enable row level security;
alter table public.movement_cursor enable row level security;
