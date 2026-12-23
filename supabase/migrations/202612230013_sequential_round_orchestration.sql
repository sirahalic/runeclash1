-- RuneClash sequential round orchestration.
-- A match may start when Slagalica is ready; each following round is activated
-- atomically only after the previous round is server-confirmed finished.
begin;

create or replace function public.activate_match_if_ready(p_match_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 m public.matches%rowtype;
 first_round public.match_rounds%rowtype;
 n integer;
 v_slagalica_ready boolean:=false;
 now_at timestamptz:=clock_timestamp();
 started jsonb;
begin
 select * into m from public.matches where id=p_match_id for update;
 if not found or m.status not in('queued','active') then raise exception 'match_not_available'; end if;
 if m.status='active' then
  select * into first_round from public.match_rounds where match_id=p_match_id and status='active' order by round_index limit 1;
  return jsonb_build_object('status','active','matchId',p_match_id,'currentRoundId',first_round.id,'currentRoundType',first_round.round_type,'deadlineAt',first_round.deadline_at);
 end if;
 select count(*) into n from public.match_rounds where match_id=p_match_id;
 if n<>6 or exists(select 1 from public.match_rounds where match_id=p_match_id and (
   (round_index=0 and round_type<>'slagalica') or
   (round_index=1 and round_type<>'memorystrike') or
   (round_index=2 and round_type<>'kombinacije') or
   (round_index=3 and round_type<>'spojnice') or
   (round_index=4 and round_type<>'pitanja') or
   (round_index=5 and round_type<>'asocijacije'))) then
  raise exception 'invalid_match_round_sequence';
 end if;
 select ready into v_slagalica_ready from public.round_engine_registry where round_type='slagalica';
 if coalesce(v_slagalica_ready,false)=false then
  return jsonb_build_object('status','waiting_for_engine','matchId',p_match_id,'roundType','slagalica');
 end if;
 if m.player_a is null or m.player_b is null then raise exception 'two_players_required'; end if;
 select * into first_round from public.match_rounds where match_id=p_match_id and round_index=0 for update;
 if not found or first_round.status<>'pending' or first_round.round_type<>'slagalica' then raise exception 'first_round_unavailable'; end if;
 update public.matches set status='active',started_at=now_at where id=p_match_id;
 update public.match_rounds set status='active',started_at=now_at,deadline_at=now_at+interval '45 seconds' where id=first_round.id;
 started:=public.slagalica_start_round(p_match_id,first_round.id);
 select * into first_round from public.match_rounds where id=first_round.id;
 return jsonb_build_object('status','active','matchId',p_match_id,'currentRoundId',first_round.id,'currentRoundType','slagalica','roundIndex',0,'deadlineAt',first_round.deadline_at,'roundStarted',started);
end $$;

create or replace function public.advance_match_round(p_match_id uuid,p_player_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 m public.matches%rowtype;
 active_round public.match_rounds%rowtype;
 next_round public.match_rounds%rowtype;
 last_index integer:=-1;
 v_ready boolean:=false;
 v_started jsonb;
 v_now timestamptz:=clock_timestamp();
begin
 select * into m from public.matches where id=p_match_id for update;
 if not found or p_player_id not in(m.player_a,m.player_b) then raise exception 'match_not_found'; end if;
 if m.status='finished' then
  return jsonb_build_object('status','finished','matchId',p_match_id,'scores',m.scores);
 end if;
 if m.status<>'active' then
  return jsonb_build_object('status',m.status,'matchId',p_match_id);
 end if;

 select * into active_round from public.match_rounds
 where match_id=p_match_id and status='active' order by round_index limit 1 for update;

 if found then
  last_index:=active_round.round_index;
  if active_round.round_type='slagalica' then
   perform public.slagalica_get_state(p_match_id,active_round.id,p_player_id);
  elsif active_round.round_type='memorystrike' then
   perform public.memorystrike_get_state(p_match_id,active_round.id,p_player_id);
  elsif active_round.round_type='pitanja' then
   perform public.advance_pitanja_question(p_match_id,active_round.id);
  end if;
  select * into active_round from public.match_rounds
   where match_id=p_match_id and status='active' order by round_index limit 1;
  if found then
   return jsonb_build_object('status','active','matchId',p_match_id,
    'currentRoundId',active_round.id,'currentRoundType',active_round.round_type,
    'roundIndex',active_round.round_index,'deadlineAt',active_round.deadline_at);
  end if;
 else
  select coalesce(max(round_index),-1) into last_index
   from public.match_rounds where match_id=p_match_id and status='finished';
 end if;

 select * into next_round from public.match_rounds
 where match_id=p_match_id and status='pending' and round_index>last_index
 order by round_index limit 1 for update;

 if not found then
  if exists(select 1 from public.match_rounds where match_id=p_match_id and status<>'finished') then
   return jsonb_build_object('status','waiting_for_engine','matchId',p_match_id,'reason','round_sequence_incomplete');
  end if;
  update public.matches set status='finished',finished_at=v_now where id=p_match_id;
  return jsonb_build_object('status','finished','matchId',p_match_id,'scores',m.scores);
 end if;

 select ready into v_ready from public.round_engine_registry where round_type=next_round.round_type;
 if coalesce(v_ready,false)=false then
  return jsonb_build_object('status','waiting_for_engine','matchId',p_match_id,
   'currentRoundId',next_round.id,'currentRoundType',next_round.round_type,'roundIndex',next_round.round_index);
 end if;

 if next_round.round_type not in('slagalica','memorystrike','pitanja') then
  return jsonb_build_object('status','waiting_for_engine','matchId',p_match_id,
   'currentRoundId',next_round.id,'currentRoundType',next_round.round_type,'roundIndex',next_round.round_index,
   'reason','engine_start_not_implemented');
 end if;

 if next_round.round_type='slagalica' then
  update public.match_rounds set status='active',started_at=v_now,deadline_at=v_now+interval '45 seconds'
   where id=next_round.id;
  v_started:=public.slagalica_start_round(p_match_id,next_round.id);
 elsif next_round.round_type='memorystrike' then
  update public.match_rounds set status='active',started_at=v_now,deadline_at=v_now+interval '296 seconds'
   where id=next_round.id;
  v_started:=public.memorystrike_start_round(p_match_id,next_round.id);
 elsif next_round.round_type='pitanja' then
  if (select count(*) from public.round_questions where round_id=next_round.id)<>6 then
   return jsonb_build_object('status','waiting_for_engine','matchId',p_match_id,
    'currentRoundId',next_round.id,'currentRoundType',next_round.round_type,'reason','pitanja_tasks_not_prepared');
  end if;
  update public.match_rounds set status='active',started_at=v_now,deadline_at=v_now+interval '60 seconds'
   where id=next_round.id;
  v_started:=public.start_pitanja_round(p_match_id,next_round.id);
 end if;

 select * into next_round from public.match_rounds where id=next_round.id;
 return jsonb_build_object('status','active','matchId',p_match_id,
  'currentRoundId',next_round.id,'currentRoundType',next_round.round_type,
  'roundIndex',next_round.round_index,'deadlineAt',next_round.deadline_at,'roundStarted',v_started);
end $$;

revoke all on function public.advance_match_round(uuid,uuid) from public,anon,authenticated;
grant execute on function public.advance_match_round(uuid,uuid) to service_role;
comment on table public.round_engine_registry is 'Each discipline is activated only after its own server engine and content have passed readiness checks.';
comment on function public.advance_match_round(uuid,uuid) is
 'Service-role only. Advances a two-player match atomically after the current server round is finished; never skips an unready engine.';

commit;
