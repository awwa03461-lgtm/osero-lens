-- Osero Lens database. Safe to run repeatedly.
create table if not exists streams (
  id text primary key,
  chain_id integer not null,
  start_block bigint not null,
  cursor_block bigint not null,           -- everything in [start_block, cursor_block) has been read
  head_block bigint,
  last_error text,
  updated_at timestamptz not null default now()
);
-- One row per committed page. Together they must cover [start_block, cursor_block) without holes.
create table if not exists scanned_ranges (
  stream_id text not null references streams(id) on delete cascade,
  from_block bigint not null,
  to_block bigint not null,               -- exclusive
  events integer not null,
  scanned_at timestamptz not null default now(),
  primary key (stream_id, from_block),
  check (to_block > from_block)
);
create table if not exists tag_events (
  chain_id integer not null,
  block_number bigint not null,
  log_index integer not null,
  tx_hash text not null,
  ts bigint not null,
  code integer not null,
  wallet text not null,
  assets_usd numeric(38,6) not null,
  shares numeric(78,0) not null,
  primary key (chain_id, block_number, log_index)
);
create index if not exists tag_events_wallet on tag_events (wallet, chain_id);
create index if not exists tag_events_code on tag_events (code);
create table if not exists wallets (
  chain_id integer not null,
  wallet text not null,
  first_tag_ts bigint not null,
  scanned_to bigint not null default 0,   -- sUSDS transfers of this wallet are complete below this block
  is_contract boolean,
  primary key (chain_id, wallet)
);
create table if not exists transfers (
  chain_id integer not null,
  block_number bigint not null,
  log_index integer not null,
  tx_hash text not null,
  ts bigint not null,
  sender text not null,
  receiver text not null,
  shares numeric(78,0) not null,
  primary key (chain_id, block_number, log_index)
);
create index if not exists transfers_sender on transfers (chain_id, sender);
create index if not exists transfers_receiver on transfers (chain_id, receiver);
create table if not exists rate_changes (ts bigint primary key, block_number bigint not null, ssr numeric(78,0) not null);
create table if not exists checks (
  id bigint generated always as identity primary key,
  name text not null, passed boolean not null, detail jsonb not null, ran_at timestamptz not null default now()
);
create index if not exists checks_name on checks (name, ran_at desc);
create table if not exists snapshots (
  kind text not null, as_of timestamptz not null, payload jsonb not null, publishable boolean not null default false,
  primary key (kind, as_of)
);
create table if not exists watched_pages (
  url text not null, hash text not null, facts jsonb not null, first_seen timestamptz not null default now(), last_seen timestamptz not null default now(),
  primary key (url, hash)
);
-- Short-lived cache for Tag Check. Rows older than seven days are deleted on every sync.
create table if not exists lookup_cache (
  chain_id integer not null, wallet text not null, scanned_to bigint not null, logs jsonb not null, complete boolean not null, updated_at timestamptz not null default now(),
  primary key (chain_id, wallet)
);
