-- G$ Movement round 3 (28 Dec 2026 – 11 Jan 2027): players can cheer the same card as many
-- times as they like, so the one-per-card-per-day rule leaves the database.
-- Outside the round the app still allows one a day (lib/bingo/cheers-server.ts).
-- tx_hash stays unique, so no cheer is ever counted twice.
-- RUN BEFORE THE NEW APP VERSION GOES LIVE. Safe to run more than once, and safe to
-- run before the new app version is live.

alter table public.card_cheers
  drop constraint if exists card_cheers_attempt_id_from_wallet_lagos_day_key;

-- Keeps the once-a-day lookup fast now that the constraint's index is gone.
create index if not exists card_cheers_from_day_idx
  on public.card_cheers (attempt_id, from_wallet, lagos_day);

notify pgrst, 'reload schema';
