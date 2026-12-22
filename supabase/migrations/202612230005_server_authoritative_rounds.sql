-- RuneClash security phase 3: server-authoritative round state and idempotent move ledger.
-- These tables are deliberately inaccessible to anon/authenticated clients.
-- Edge Functions must validate the caller, lock the round row, validate deadlines,
-- validate the move against server-held state, score once, and write the result atomically.

begin;

create table if not exists public.match_rounds (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  round_index smallint not null check (round_index between 0 and 5),
  round_type text not null,
  task_id text references public.tasks(id),
  status text not null default 'pending'
    check (status in ('pending', 'active', 'finished', 'cancelled')),
  started_at timestamptz,
  deadline_at timestamptz,
  finished_at timestamptz,
  -- Canonical state, answers, seeds and solutions stay server-side.
  server_state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (match_id, round_index),
  check (
    (status = 'pending' and started_at is null and deadline_at is null)
    or
    (status <> 'pending' and started_at is not null and deadline_at is not null)
  )
);

create index if not exists match_rounds_match_status_idx
  on public.match_rounds(match_id, status, round_index);

create table if not exists public.match_moves (
  id bigint generated always as identity primary key,
  round_id uuid not null references public.match_rounds(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  idempotency_key uuid not null,
  move_type text not null,
  -- Raw submitted move and canonical evaluation are never client-readable.
  submitted_move jsonb not null,
  evaluation jsonb not null default '{}'::jsonb,
  awarded_points integer not null default 0,
  accepted boolean not null default false,
  received_at timestamptz not null default now(),
  unique (round_id, player_id, idempotency_key)
);

create index if not exists match_moves_round_player_idx
  on public.match_moves(round_id, player_id, received_at);

alter table public.match_rounds enable row level security;
alter table public.match_moves enable row level security;

revoke all on table public.match_rounds from anon, authenticated;
revoke all on table public.match_moves from anon, authenticated;

comment on table public.match_rounds is
  'Server-only canonical round state. Never send server_state directly to a client.';
comment on table public.match_moves is
  'Server-only move ledger. Idempotency key prevents duplicate scoring for a retried submission.';

commit;
