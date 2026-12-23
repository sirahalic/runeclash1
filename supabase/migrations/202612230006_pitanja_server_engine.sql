-- RuneClash phase 5: server-authoritative Pitanja (six questions, 10 seconds each).
-- Apply to a dedicated Supabase test project first. Client roles never receive answer keys.

begin;

create table if not exists public.round_questions (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.match_rounds(id) on delete cascade,
  question_index smallint not null check (question_index between 0 and 5),
  task_id text not null references public.tasks(id),
  status text not null default 'pending'
    check (status in ('pending', 'active', 'finished', 'cancelled')),
  started_at timestamptz,
  deadline_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  unique (round_id, question_index),
  check (
    (status = 'pending' and started_at is null and deadline_at is null)
    or
    (status <> 'pending' and started_at is not null and deadline_at is not null)
  ),
  check (
    status = 'pending'
    or deadline_at = started_at + interval '10 seconds'
  )
);

create index if not exists round_questions_active_idx
  on public.round_questions(round_id, status, question_index);

create table if not exists public.match_round_player_scores (
  round_id uuid not null references public.match_rounds(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  score integer not null default 0 check (score between 0 and 60),
  updated_at timestamptz not null default now(),
  primary key (round_id, player_id)
);

alter table public.match_moves
  add column if not exists question_id uuid references public.round_questions(id) on delete cascade;

create unique index if not exists match_moves_one_answer_per_question
  on public.match_moves(question_id, player_id)
  where question_id is not null;

alter table public.round_questions enable row level security;
alter table public.match_round_player_scores enable row level security;
revoke all on table public.round_questions, public.match_round_player_scores from anon, authenticated;

comment on table public.round_questions is
  'Server-only ordered question slots. Each Pitanja slot has a server-enforced 10-second deadline.';
comment on table public.match_round_player_scores is
  'Server-only per-player round score; Pitanja deductions are floored at zero for the round.';

create or replace function public.submit_question_answer(
  p_match_id uuid,
  p_round_id uuid,
  p_question_id uuid,
  p_player_id uuid,
  p_idempotency_key uuid,
  p_answer_index smallint,
  p_locale text
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.matches%rowtype;
  v_round public.match_rounds%rowtype;
  v_question public.round_questions%rowtype;
  v_existing public.match_moves%rowtype;
  v_correct_index smallint;
  v_now timestamptz;
  v_old_score integer;
  v_new_score integer;
  v_awarded integer;
  v_bonus integer := 0;
  v_correct boolean;
  v_move_id bigint;
  v_evaluation jsonb;
  v_total integer;
begin
  if p_answer_index is null or p_answer_index < 0 or p_answer_index > 3 then
    raise exception 'invalid_answer' using errcode = '22023';
  end if;
  if p_locale is null or p_locale !~ '^[a-z]{2}(-[A-Z]{2})?$' then
    raise exception 'invalid_locale' using errcode = '22023';
  end if;

  select * into v_match
  from public.matches
  where id = p_match_id
  for update;

  if not found or v_match.status <> 'active'
     or (v_match.player_a <> p_player_id and v_match.player_b <> p_player_id) then
    raise exception 'match_not_found' using errcode = '42501';
  end if;

  select * into v_round
  from public.match_rounds
  where id = p_round_id and match_id = p_match_id
  for update;

  if not found or v_round.round_type <> 'pitanja' or v_round.status <> 'active' then
    raise exception 'round_not_active' using errcode = '22023';
  end if;

  select * into v_question
  from public.round_questions
  where id = p_question_id and round_id = p_round_id
  for update;

  if not found then
    raise exception 'question_not_found' using errcode = '22023';
  end if;

  -- Retries return the original receipt, even if the deadline has since passed.
  select * into v_existing
  from public.match_moves
  where round_id = p_round_id
    and player_id = p_player_id
    and idempotency_key = p_idempotency_key;

  if found then
    return jsonb_build_object(
      'moveId', v_existing.id,
      'awardedPoints', v_existing.awarded_points,
      'score', coalesce((v_existing.evaluation->>'scoreAfter')::integer, 0),
      'correct', coalesce((v_existing.evaluation->>'correct')::boolean, false),
      'speedBonus', coalesce((v_existing.evaluation->>'speedBonus')::integer, 0),
      'duplicate', true
    );
  end if;

  -- A second tap with a different key must not create a second attempt.
  select * into v_existing
  from public.match_moves
  where question_id = p_question_id and player_id = p_player_id;

  if found then
    return jsonb_build_object(
      'moveId', v_existing.id,
      'awardedPoints', v_existing.awarded_points,
      'score', coalesce((v_existing.evaluation->>'scoreAfter')::integer, 0),
      'correct', coalesce((v_existing.evaluation->>'correct')::boolean, false),
      'speedBonus', coalesce((v_existing.evaluation->>'speedBonus')::integer, 0),
      'duplicate', true
    );
  end if;

  v_now := clock_timestamp();
  if v_question.status <> 'active' or v_question.started_at is null
     or v_now >= v_question.deadline_at then
    raise exception 'question_deadline_passed' using errcode = '22023';
  end if;

  select answer_index into v_correct_index
  from public.task_translations
  where task_id = v_question.task_id and locale = p_locale;

  if v_correct_index is null then
    raise exception 'question_translation_unavailable' using errcode = '22023';
  end if;

  v_correct := p_answer_index = v_correct_index;
  if v_correct then
    v_bonus := least(3, greatest(0,
      floor(3 * greatest(0, extract(epoch from (v_question.deadline_at - v_now)) / 10)
    )::integer));
    v_awarded := 7 + v_bonus;
  else
    v_awarded := -3;
  end if;

  insert into public.match_round_player_scores(round_id, player_id, score)
  values (p_round_id, p_player_id, 0)
  on conflict (round_id, player_id) do nothing;

  select score into v_old_score
  from public.match_round_player_scores
  where round_id = p_round_id and player_id = p_player_id
  for update;

  v_new_score := greatest(0, least(60, v_old_score + v_awarded));
  v_awarded := v_new_score - v_old_score;
  v_evaluation := jsonb_build_object(
    'correct', v_correct,
    'speedBonus', v_bonus,
    'scoreAfter', v_new_score
  );

  insert into public.match_moves(
    round_id, question_id, player_id, idempotency_key, move_type,
    submitted_move, evaluation, awarded_points, accepted, received_at
  ) values (
    p_round_id, p_question_id, p_player_id, p_idempotency_key, 'pitanja_answer',
    jsonb_build_object('answerIndex', p_answer_index, 'locale', p_locale),
    v_evaluation, v_awarded, true, v_now
  ) returning id into v_move_id;

  update public.match_round_player_scores
  set score = v_new_score, updated_at = v_now
  where round_id = p_round_id and player_id = p_player_id;

  -- Keep the match's public total in sync using only the server-computed score delta.
  v_total := coalesce((v_match.scores ->> p_player_id::text)::integer, 0) + v_awarded;
  update public.matches
  set scores = jsonb_set(coalesce(scores, '{}'::jsonb), array[p_player_id::text], to_jsonb(greatest(0, v_total)), true)
  where id = p_match_id;

  return jsonb_build_object(
    'moveId', v_move_id,
    'awardedPoints', v_awarded,
    'score', v_new_score,
    'correct', v_correct,
    'speedBonus', v_bonus,
    'duplicate', false
  );
end;
$$;

revoke all on function public.submit_question_answer(uuid, uuid, uuid, uuid, uuid, smallint, text) from public, anon, authenticated;
grant execute on function public.submit_question_answer(uuid, uuid, uuid, uuid, uuid, smallint, text) to service_role;

-- Match orchestration calls this once after inserting the six reviewed question slots.
create or replace function public.start_pitanja_round(
  p_match_id uuid,
  p_round_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.matches%rowtype;
  v_round public.match_rounds%rowtype;
  v_first public.round_questions%rowtype;
  v_count integer;
  v_valid integer;
  v_now timestamptz;
begin
  select * into v_match from public.matches
  where id = p_match_id
  for update;
  if not found or v_match.status <> 'active' then
    raise exception 'match_not_active' using errcode = '22023';
  end if;

  select * into v_round from public.match_rounds
  where id = p_round_id and match_id = p_match_id
  for update;
  if not found or v_round.round_type <> 'pitanja' or v_round.status <> 'active' then
    raise exception 'round_not_active' using errcode = '22023';
  end if;

  select count(*) into v_count
  from public.round_questions where round_id = p_round_id;
  select count(*) into v_valid
  from public.round_questions q
  join public.tasks t on t.id = q.task_id
  where q.round_id = p_round_id and t.round_type = 'pitanja' and t.active;

  if v_count <> 6 or v_valid <> 6 then
    raise exception 'pitanja_requires_six_active_tasks' using errcode = '22023';
  end if;

  if exists (select 1 from public.round_questions where round_id = p_round_id and status <> 'pending') then
    raise exception 'round_already_started' using errcode = '22023';
  end if;

  select * into v_first from public.round_questions
  where round_id = p_round_id and question_index = 0
  for update;
  if not found then
    raise exception 'first_question_missing' using errcode = '22023';
  end if;

  v_now := clock_timestamp();
  update public.round_questions
  set status = 'active', started_at = v_now, deadline_at = v_now + interval '10 seconds'
  where id = v_first.id;

  return jsonb_build_object('started', true, 'questionIndex', 0, 'deadlineAt', v_now + interval '10 seconds');
end;
$$;

revoke all on function public.start_pitanja_round(uuid, uuid) from public, anon, authenticated;
grant execute on function public.start_pitanja_round(uuid, uuid) to service_role;

-- Called only by an authenticated Edge Function after checking match membership.
create or replace function public.advance_pitanja_question(
  p_match_id uuid,
  p_round_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_round public.match_rounds%rowtype;
  v_current public.round_questions%rowtype;
  v_next public.round_questions%rowtype;
  v_players integer;
  v_answers integer;
  v_now timestamptz;
begin
  select * into v_round from public.match_rounds
  where id = p_round_id and match_id = p_match_id
  for update;
  if not found or v_round.round_type <> 'pitanja' or v_round.status <> 'active' then
    return jsonb_build_object('advanced', false);
  end if;

  select * into v_current from public.round_questions
  where round_id = p_round_id and status = 'active'
  order by question_index limit 1
  for update;
  if not found then
    return jsonb_build_object('advanced', false);
  end if;

  select case when bot_opponent then 1 else 2 end into v_players
  from public.matches
  where id = p_match_id and status = 'active';
  if v_players is null then
    return jsonb_build_object('advanced', false);
  end if;

  select count(*) into v_answers
  from public.match_moves
  where question_id = v_current.id and accepted;

  v_now := clock_timestamp();
  if v_answers < v_players and v_now < v_current.deadline_at then
    return jsonb_build_object('advanced', false, 'questionIndex', v_current.question_index);
  end if;

  update public.round_questions
  set status = 'finished', finished_at = v_now
  where id = v_current.id;

  select * into v_next from public.round_questions
  where round_id = p_round_id and question_index = v_current.question_index + 1
    and status = 'pending'
  for update;

  if found then
    update public.round_questions
    set status = 'active', started_at = v_now, deadline_at = v_now + interval '10 seconds'
    where id = v_next.id;
    return jsonb_build_object('advanced', true, 'questionIndex', v_next.question_index);
  end if;

  update public.match_rounds
  set status = 'finished', finished_at = v_now
  where id = p_round_id;

  return jsonb_build_object('advanced', true, 'roundFinished', true);
end;
$$;

revoke all on function public.advance_pitanja_question(uuid, uuid) from public, anon, authenticated;
grant execute on function public.advance_pitanja_question(uuid, uuid) to service_role;

commit;
