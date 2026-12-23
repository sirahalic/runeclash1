-- RuneClash Asocijacije: private clues and server-authoritative scoring.
begin;
create table if not exists public.asocijacije_player_states (
 round_id uuid not null references public.match_rounds(id) on delete cascade,
 player_id uuid not null references public.players(id) on delete cascade,
 revealed_counts smallint[] not null default array[0,0,0,0]::smallint[],
 solved_columns smallint[] not null default '{}',
 score integer not null default 0 check(score between -200 and 80),
 final_solved boolean not null default false,
 status text not null default 'active' check(status in('active','finished')),
 penalty_until timestamptz,
 last_result jsonb,
 updated_at timestamptz not null default clock_timestamp(),
 primary key(round_id,player_id)
);
alter table public.asocijacije_player_states enable row level security;
revoke all on public.asocijacije_player_states from anon,authenticated;

create or replace function public.asocijacije_start_round(p_match_id uuid,p_round_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; r public.match_rounds%rowtype; t public.tasks%rowtype; v_now timestamptz:=clock_timestamp(); v_prompt text; v_columns jsonb;
begin
 select * into m from public.matches where id=p_match_id for update;
 if not found or m.status<>'active' or m.player_a is null or m.player_b is null then raise exception 'match_not_active'; end if;
 select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id for update;
 if not found or r.round_type<>'asocijacije' or r.status<>'active' then raise exception 'round_not_active'; end if;
 if r.server_state<>'{}'::jsonb then
  if exists(select 1 from public.asocijacije_player_states where round_id=p_round_id) then return jsonb_build_object('started',true,'duplicate',true,'deadlineAt',r.deadline_at); end if;
  raise exception 'round_already_started';
 end if;
 select * into t from public.tasks where round_type='asocijacije' and active=true
  and (arena_scope='global' or (arena_scope=m.arena_scope and country_code is not distinct from m.country_code))
  and jsonb_typeof(payload->'columns')='array' and jsonb_array_length(payload->'columns')=4
  and length(trim(payload->>'final_answer'))>0
  and not exists(select 1 from jsonb_array_elements(payload->'columns') c
    where jsonb_typeof(c->'clues')<>'array' or jsonb_array_length(c->'clues')<>4
     or length(trim(c->>'answer'))=0)
 order by random() limit 1;
 if not found then raise exception 'asocijacije_task_unavailable'; end if;
 v_columns:=t.payload->'columns';
 select prompt into v_prompt from public.task_translations where task_id=t.id and locale='sr';
 if v_prompt is null then raise exception 'asocijacije_translation_unavailable'; end if;
 update public.match_rounds set task_id=t.id,
  server_state=jsonb_build_object('columns',v_columns,'finalAnswer',t.payload->>'final_answer','prompt',v_prompt),
  deadline_at=v_now+interval '75 seconds' where id=p_round_id;
 insert into public.asocijacije_player_states(round_id,player_id) values(p_round_id,m.player_a),(p_round_id,m.player_b);
 return jsonb_build_object('started',true,'deadlineAt',v_now+interval '75 seconds');
end $$;

create or replace function public.asocijacije_get_state(p_match_id uuid,p_round_id uuid,p_player_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; r public.match_rounds%rowtype; s public.asocijacije_player_states%rowtype; o public.asocijacije_player_states%rowtype; v_opponent uuid; v_now timestamptz:=clock_timestamp(); v_columns jsonb:='[]'::jsonb; i integer;
begin
 select * into m from public.matches where id=p_match_id and (player_a=p_player_id or player_b=p_player_id) for update;
 if not found then raise exception 'match_not_found'; end if;
 select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id for update;
 if not found or r.round_type<>'asocijacije' then raise exception 'round_not_found'; end if;
 select * into s from public.asocijacije_player_states where round_id=p_round_id and player_id=p_player_id for update;
 if not found then raise exception 'asocijacije_not_started'; end if;
 if r.status='active' and v_now>=r.deadline_at then
  update public.asocijacije_player_states set status='finished',updated_at=v_now where round_id=p_round_id and status='active';
  update public.match_rounds set status='finished',finished_at=v_now where id=p_round_id;
 end if;
 for i in 0..3 loop
  v_columns:=v_columns||jsonb_build_array(jsonb_build_object(
   'index',i,'clues',(select coalesce(jsonb_agg(value order by ord),'[]'::jsonb)
     from jsonb_array_elements(r.server_state->'columns'->i->'clues') with ordinality x(value,ord)
     where ord<=s.revealed_counts[i+1]),
   'revealedCount',s.revealed_counts[i+1],
   'solved',i=any(s.solved_columns)));
 end loop;
 v_opponent:=case when m.player_a=p_player_id then m.player_b else m.player_a end;
 select * into o from public.asocijacije_player_states where round_id=p_round_id and player_id=v_opponent;
 select * into s from public.asocijacije_player_states where round_id=p_round_id and player_id=p_player_id;
 return jsonb_build_object('roundStatus',(select status from public.match_rounds where id=p_round_id),
  'prompt',r.server_state->>'prompt','columns',v_columns,'solvedColumns',to_jsonb(s.solved_columns),
  'score',s.score,'opponentScore',o.score,'finalSolved',s.final_solved,'status',s.status,
  'penaltyUntil',s.penalty_until,'lastResult',s.last_result,'deadlineAt',r.deadline_at,'serverNow',v_now,
  'finalAvailable',cardinality(s.solved_columns)=4);
end $$;

create or replace function public.asocijacije_reveal_clue(p_match_id uuid,p_round_id uuid,p_player_id uuid,p_column smallint)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.match_rounds%rowtype; s public.asocijacije_player_states%rowtype; v_now timestamptz:=clock_timestamp(); v_count integer;
begin
 if p_column not between 0 and 3 then raise exception 'invalid_column'; end if;
 select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id and round_type='asocijacije' for update;
 if not found or r.status<>'active' then raise exception 'round_not_active'; end if;
 select * into s from public.asocijacije_player_states where round_id=p_round_id and player_id=p_player_id for update;
 if not found or s.status<>'active' then raise exception 'asocijacije_not_active'; end if;
 if v_now>=r.deadline_at then raise exception 'deadline_passed'; end if;
 if s.penalty_until is not null and v_now<s.penalty_until then raise exception 'penalty_active'; end if;
 if p_column=any(s.solved_columns) then raise exception 'column_already_solved'; end if;
 v_count:=s.revealed_counts[p_column+1];
 if v_count>=4 then raise exception 'all_clues_revealed'; end if;
 s.revealed_counts[p_column+1]:=v_count+1;
 update public.asocijacije_player_states set revealed_counts=s.revealed_counts,updated_at=v_now where round_id=p_round_id and player_id=p_player_id;
 return jsonb_build_object('revealedCount',v_count+1);
end $$;

create or replace function public.asocijacije_submit_column(p_match_id uuid,p_round_id uuid,p_player_id uuid,p_idempotency_key uuid,p_column smallint,p_answer text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.match_rounds%rowtype; s public.asocijacije_player_states%rowtype; old public.match_moves%rowtype; v_now timestamptz:=clock_timestamp(); v_correct boolean; v_score integer;
begin
 if p_column not between 0 and 3 or p_answer is null or length(trim(p_answer))=0 or length(p_answer)>120 then raise exception 'invalid_answer'; end if;
 select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id and round_type='asocijacije' for update;
 if not found or r.status<>'active' then raise exception 'round_not_active'; end if;
 select * into old from public.match_moves where round_id=p_round_id and player_id=p_player_id and idempotency_key=p_idempotency_key;
 if found then return jsonb_build_object('duplicate',true,'evaluation',old.evaluation,'awardedPoints',old.awarded_points); end if;
 select * into s from public.asocijacije_player_states where round_id=p_round_id and player_id=p_player_id for update;
 if not found or s.status<>'active' then raise exception 'asocijacije_not_active'; end if;
 if v_now>=r.deadline_at then raise exception 'deadline_passed'; end if;
 if s.penalty_until is not null and v_now<s.penalty_until then raise exception 'penalty_active'; end if;
 if p_column=any(s.solved_columns) then raise exception 'column_already_solved'; end if;
 v_correct:=upper(regexp_replace(trim(p_answer),'\s+',' ','g'))=upper(regexp_replace(r.server_state->'columns'->p_column->>'answer','\s+',' ','g'));
 v_score:=case when v_correct then 10 else -5 end;
 update public.asocijacije_player_states set
  solved_columns=case when v_correct then array_append(solved_columns,p_column) else solved_columns end,
  score=score+v_score,penalty_until=case when v_correct then null else v_now+interval '3 seconds' end,
  last_result=jsonb_build_object('column',p_column,'correct',v_correct,'awardedPoints',v_score),
  updated_at=v_now where round_id=p_round_id and player_id=p_player_id;
 insert into public.match_moves(round_id,player_id,idempotency_key,move_type,submitted_move,evaluation,awarded_points,accepted,received_at)
 values(p_round_id,p_player_id,p_idempotency_key,'asocijacije_column',jsonb_build_object('column',p_column,'answer',p_answer),
  jsonb_build_object('correct',v_correct),v_score,true,v_now);
 update public.matches set scores=jsonb_set(coalesce(scores,'{}'::jsonb),array[p_player_id::text],
  to_jsonb(coalesce((scores->>p_player_id::text)::integer,0)+v_score),true) where id=p_match_id;
 return jsonb_build_object('correct',v_correct,'awardedPoints',v_score,'penaltyUntil',case when v_correct then null else v_now+interval '3 seconds' end);
end $$;

create or replace function public.asocijacije_submit_final(p_match_id uuid,p_round_id uuid,p_player_id uuid,p_idempotency_key uuid,p_answer text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare r public.match_rounds%rowtype; s public.asocijacije_player_states%rowtype; old public.match_moves%rowtype; v_now timestamptz:=clock_timestamp(); v_correct boolean; v_score integer;
begin
 if p_answer is null or length(trim(p_answer))=0 or length(p_answer)>160 then raise exception 'invalid_answer'; end if;
 select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id and round_type='asocijacije' for update;
 if not found or r.status<>'active' then raise exception 'round_not_active'; end if;
 select * into old from public.match_moves where round_id=p_round_id and player_id=p_player_id and idempotency_key=p_idempotency_key;
 if found then return jsonb_build_object('duplicate',true,'evaluation',old.evaluation,'awardedPoints',old.awarded_points); end if;
 select * into s from public.asocijacije_player_states where round_id=p_round_id and player_id=p_player_id for update;
 if not found or s.status<>'active' then raise exception 'asocijacije_not_active'; end if;
 if v_now>=r.deadline_at then raise exception 'deadline_passed'; end if;
 if s.penalty_until is not null and v_now<s.penalty_until then raise exception 'penalty_active'; end if;
 if cardinality(s.solved_columns)<>4 then raise exception 'columns_not_solved'; end if;
 if s.final_solved then raise exception 'final_already_solved'; end if;
 v_correct:=upper(regexp_replace(trim(p_answer),'\s+',' ','g'))=upper(regexp_replace(r.server_state->>'finalAnswer','\s+',' ','g'));
 v_score:=case when v_correct then 40 else -5 end;
 update public.asocijacije_player_states set final_solved=v_correct,score=score+v_score,
  status=case when v_correct then 'finished' else 'active' end,
  penalty_until=case when v_correct then null else v_now+interval '3 seconds' end,
  last_result=jsonb_build_object('final',true,'correct',v_correct,'awardedPoints',v_score),
  updated_at=v_now where round_id=p_round_id and player_id=p_player_id;
 insert into public.match_moves(round_id,player_id,idempotency_key,move_type,submitted_move,evaluation,awarded_points,accepted,received_at)
 values(p_round_id,p_player_id,p_idempotency_key,'asocijacije_final',jsonb_build_object('answer',p_answer),
  jsonb_build_object('correct',v_correct),v_score,true,v_now);
 update public.matches set scores=jsonb_set(coalesce(scores,'{}'::jsonb),array[p_player_id::text],
  to_jsonb(coalesce((scores->>p_player_id::text)::integer,0)+v_score),true) where id=p_match_id;
 if not exists(select 1 from public.asocijacije_player_states where round_id=p_round_id and status='active') then
  update public.match_rounds set status='finished',finished_at=v_now where id=p_round_id;
 end if;
 return jsonb_build_object('correct',v_correct,'awardedPoints',v_score,'finalSolved',v_correct);
end $$;

revoke all on function public.asocijacije_start_round(uuid,uuid) from public,anon,authenticated;
revoke all on function public.asocijacije_get_state(uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function public.asocijacije_reveal_clue(uuid,uuid,uuid,smallint) from public,anon,authenticated;
revoke all on function public.asocijacije_submit_column(uuid,uuid,uuid,uuid,smallint,text) from public,anon,authenticated;
revoke all on function public.asocijacije_submit_final(uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.asocijacije_start_round(uuid,uuid) to service_role;
grant execute on function public.asocijacije_get_state(uuid,uuid,uuid) to service_role;
grant execute on function public.asocijacije_reveal_clue(uuid,uuid,uuid,smallint) to service_role;
grant execute on function public.asocijacije_submit_column(uuid,uuid,uuid,uuid,smallint,text) to service_role;
grant execute on function public.asocijacije_submit_final(uuid,uuid,uuid,uuid,text) to service_role;
commit;
