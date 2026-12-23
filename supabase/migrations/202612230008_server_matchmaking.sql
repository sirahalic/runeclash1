-- RuneClash phase 8: atomic server-side 1v1 matchmaking.
-- A successful pairing creates a queued lobby with all six rounds in the approved order.
-- No round is activated here: all six round engines must be production-ready first.

begin;

create table if not exists public.matchmaking_queue (
  player_id uuid primary key references public.players(id) on delete cascade,
  arena_scope text not null check (arena_scope in ('local', 'global')),
  country_code char(2),
  rating integer not null default 1000 check (rating between 0 and 100000),
  queued_at timestamptz not null default clock_timestamp(),
  check (
    (arena_scope = 'local' and country_code is not null)
    or (arena_scope = 'global' and country_code is null)
  )
);

create index if not exists matchmaking_queue_order_idx
  on public.matchmaking_queue(arena_scope, country_code, queued_at, rating);

alter table public.matchmaking_queue enable row level security;
revoke all on table public.matchmaking_queue from anon, authenticated;

create or replace function public.join_matchmaking_queue(
  p_player_id uuid,
  p_arena_scope text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_player public.players%rowtype;
  v_candidate public.matchmaking_queue%rowtype;
  v_existing_match public.matches%rowtype;
  v_match_id uuid;
  v_country char(2);
  v_rating integer;
  v_opponent_nickname text;
begin
  if p_arena_scope not in ('local', 'global') then
    raise exception 'invalid_arena_scope' using errcode = '22023';
  end if;

  -- Serialize queue mutations to guarantee that one player cannot be paired twice.
  perform pg_advisory_xact_lock(hashtext('runeclash:matchmaking:queue'));

  select * into v_player
  from public.players
  where id = p_player_id
  for update;

  if not found then
    raise exception 'player_profile_missing' using errcode = '23503';
  end if;

  v_country := case when p_arena_scope = 'local' then v_player.country_code else null end;
  v_rating := coalesce(v_player.rating, 1000);

  if p_arena_scope = 'local' and v_country is null then
    raise exception 'country_required_for_local_queue' using errcode = '22023';
  end if;

  -- If the player already belongs to a waiting or active match, return it instead
  -- of creating another match or queue entry.
  select * into v_existing_match
  from public.matches
  where status in ('queued', 'active')
    and (player_a = p_player_id or player_b = p_player_id)
  order by created_at desc
  limit 1;

  if found then
    return jsonb_build_object(
      'status', case when v_existing_match.status = 'active' then 'matched' else 'paired' end,
      'matchId', v_existing_match.id,
      'playerA', v_existing_match.player_a,
      'playerB', v_existing_match.player_b,
      'arenaScope', v_existing_match.arena_scope
    );
  end if;

  insert into public.matchmaking_queue(player_id, arena_scope, country_code, rating, queued_at)
  values (p_player_id, p_arena_scope, v_country, v_rating, clock_timestamp())
  on conflict (player_id) do update
    set arena_scope = excluded.arena_scope,
        country_code = excluded.country_code,
        rating = excluded.rating,
        queued_at = case
          when public.matchmaking_queue.arena_scope = excluded.arena_scope
           and public.matchmaking_queue.country_code is not distinct from excluded.country_code
          then public.matchmaking_queue.queued_at
          else excluded.queued_at
        end;

  select q.* into v_candidate
  from public.matchmaking_queue q
  join public.players p on p.id = q.player_id
  where q.player_id <> p_player_id
    and q.arena_scope = p_arena_scope
    and q.country_code is not distinct from v_country
    and abs(q.rating - v_rating) <= 300
  order by q.queued_at asc, q.player_id asc
  limit 1
  for update of q;

  if not found then
    return jsonb_build_object(
      'status', 'waiting',
      'arenaScope', p_arena_scope,
      'queuedAt', (select queued_at from public.matchmaking_queue where player_id = p_player_id)
    );
  end if;

  v_match_id := gen_random_uuid();
  insert into public.matches(
    id, arena_scope, country_code, status, player_a, player_b,
    bot_opponent, task_ids, scores
  ) values (
    v_match_id, p_arena_scope, v_country, 'queued', v_candidate.player_id,
    p_player_id, false, '{}', jsonb_build_object(
      v_candidate.player_id::text, 0,
      p_player_id::text, 0
    )
  );

  -- Pre-create the complete official sequence. Everything remains pending until
  -- the server has all six validated round engines and approved content.
  insert into public.match_rounds(match_id, round_index, round_type, status)
  values
    (v_match_id, 0, 'slagalica', 'pending'),
    (v_match_id, 1, 'memorystrike', 'pending'),
    (v_match_id, 2, 'kombinacije', 'pending'),
    (v_match_id, 3, 'spojnice', 'pending'),
    (v_match_id, 4, 'pitanja', 'pending'),
    (v_match_id, 5, 'asocijacije', 'pending');

  delete from public.matchmaking_queue
  where player_id in (p_player_id, v_candidate.player_id);

  select nickname into v_opponent_nickname
  from public.players where id = v_candidate.player_id;

  return jsonb_build_object(
    'status', 'paired',
    'matchId', v_match_id,
    'playerA', v_candidate.player_id,
    'playerB', p_player_id,
    'opponentId', v_candidate.player_id,
    'opponentNickname', v_opponent_nickname,
    'arenaScope', p_arena_scope,
    'roundsCreated', 6
  );
end;
$$;

create or replace function public.leave_matchmaking_queue(p_player_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtext('runeclash:matchmaking:queue'));
  delete from public.matchmaking_queue where player_id = p_player_id;
  return jsonb_build_object('status', 'left');
end;
$$;

revoke all on function public.join_matchmaking_queue(uuid, text) from public, anon, authenticated;
revoke all on function public.leave_matchmaking_queue(uuid) from public, anon, authenticated;
grant execute on function public.join_matchmaking_queue(uuid, text) to service_role;
grant execute on function public.leave_matchmaking_queue(uuid) to service_role;

comment on table public.matchmaking_queue is
  'Private server-only queue. Pairing is serialized and a player can have one queue entry.';
comment on function public.join_matchmaking_queue(uuid, text) is
  'Service-role only. Pairs two compatible players atomically and creates six pending rounds.';

commit;
