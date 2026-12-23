-- Extend sequential orchestration with the verified Kombinacije engine.
begin;
create or replace function public.advance_match_round(p_match_id uuid,p_player_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 m public.matches%rowtype;
 active_round public.match_rounds%rowtype;
 next_round public.match_rounds%rowtype;
 last_index integer:=-1;
 v_ready boolean:=false;
 v_started jsonb;
 v_presence jsonb;
 v_winner uuid;
 v_a_score integer;
 v_b_score integer;
 v_now timestamptz:=clock_timestamp();
begin
 select * into m from public.matches where id=p_match_id for update;
 if not found or p_player_id not in(m.player_a,m.player_b) then raise exception 'match_not_found'; end if;
 if m.status='finished' then
  return jsonb_build_object('status','finished','matchId',p_match_id,'scores',m.scores,'winnerId',m.winner_id,'finishReason',m.finish_reason);
 end if;
 if m.status<>'active' then
  return jsonb_build_object('status',m.status,'matchId',p_match_id);
 end if;
 v_presence:=public.check_match_presence(p_match_id);
 if coalesce(v_presence->>'status','active')<>'active' then
  return v_presence||jsonb_build_object('matchId',p_match_id);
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
  elsif active_round.round_type='kombinacije' then
   perform public.kombinacije_get_state(p_match_id,active_round.id,p_player_id);
  elsif active_round.round_type='spojnice' then
   perform public.spojnice_get_state(p_match_id,active_round.id,p_player_id);
  elsif active_round.round_type='asocijacije' then
   perform public.asocijacije_get_state(p_match_id,active_round.id,p_player_id);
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
  v_a_score:=coalesce((m.scores->>m.player_a::text)::integer,0);
  v_b_score:=coalesce((m.scores->>m.player_b::text)::integer,0);
  if v_a_score=v_b_score then
   return public.advance_match_tiebreak(p_match_id);
  end if;
  v_winner:=case when v_a_score>v_b_score then m.player_a else m.player_b end;
  update public.matches set status='finished',finished_at=v_now,winner_id=v_winner,finish_reason='score' where id=p_match_id;
  return jsonb_build_object('status','finished','matchId',p_match_id,'scores',m.scores,'winnerId',v_winner,'finishReason','score');
 end if;

 select ready into v_ready from public.round_engine_registry where round_type=next_round.round_type;
 if coalesce(v_ready,false)=false then
  return jsonb_build_object('status','waiting_for_engine','matchId',p_match_id,
   'currentRoundId',next_round.id,'currentRoundType',next_round.round_type,'roundIndex',next_round.round_index);
 end if;

 if next_round.round_type not in('slagalica','memorystrike','kombinacije','spojnice','pitanja','asocijacije') then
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
 elsif next_round.round_type='kombinacije' then
  update public.match_rounds set status='active',started_at=v_now,deadline_at=v_now+interval '60 seconds'
   where id=next_round.id;
  v_started:=public.kombinacije_start_round(p_match_id,next_round.id);
 elsif next_round.round_type='spojnice' then
  update public.match_rounds set status='active',started_at=v_now,deadline_at=v_now+interval '50 seconds'
   where id=next_round.id;
  v_started:=public.spojnice_start_round(p_match_id,next_round.id);
 elsif next_round.round_type='asocijacije' then
  update public.match_rounds set status='active',started_at=v_now,deadline_at=v_now+interval '75 seconds'
   where id=next_round.id;
  v_started:=public.asocijacije_start_round(p_match_id,next_round.id);
 elsif next_round.round_type='pitanja' then
  if (select count(*) from public.round_questions where round_id=next_round.id)=0 then
   v_started:=public.prepare_pitanja_round(p_match_id,next_round.id);
   if v_started->>'status'<>'prepared' then
    return jsonb_build_object('status','waiting_for_engine','matchId',p_match_id,
     'currentRoundId',next_round.id,'currentRoundType',next_round.round_type,'reason','pitanja_content_not_ready',
     'availableQuestions',v_started->'availableQuestions');
   end if;
  end if;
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
commit;
