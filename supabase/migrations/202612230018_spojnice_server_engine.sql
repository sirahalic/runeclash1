-- RuneClash Spojnice: server-authoritative one-shot matching round.
begin;

create table if not exists public.spojnice_player_states (
  round_id uuid not null references public.match_rounds(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  used_left smallint[] not null default '{}',
  matched_right smallint[] not null default '{}',
  left_order smallint[] not null,
  right_order smallint[] not null,
  score integer not null default 0 check (score between 0 and 48),
  status text not null default 'active' check (status in ('active','finished')),
  last_result jsonb,
  updated_at timestamptz not null default clock_timestamp(),
  primary key(round_id,player_id)
);
alter table public.spojnice_player_states enable row level security;
revoke all on public.spojnice_player_states from anon,authenticated;

create or replace function public.spojnice_start_round(p_match_id uuid,p_round_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; r public.match_rounds%rowtype; t public.tasks%rowtype;
 v_pairs jsonb; v_prompt text; v_now timestamptz:=clock_timestamp();
begin
 select * into m from public.matches where id=p_match_id for update;
 if not found or m.status<>'active' or m.player_a is null or m.player_b is null then raise exception 'match_not_active'; end if;
 select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id for update;
 if not found or r.round_type<>'spojnice' or r.status<>'active' then raise exception 'round_not_active'; end if;
 if r.server_state<>'{}'::jsonb then
  if exists(select 1 from public.spojnice_player_states where round_id=p_round_id) then
   return jsonb_build_object('started',true,'duplicate',true,'deadlineAt',r.deadline_at);
  end if;
  raise exception 'round_already_started';
 end if;
 select * into t from public.tasks
 where round_type='spojnice' and active=true
  and (arena_scope='global' or (arena_scope=m.arena_scope and country_code is not distinct from m.country_code))
  and jsonb_typeof(payload->'pairs')='array' and jsonb_array_length(payload->'pairs')=8
 order by random() limit 1;
 if not found then raise exception 'spojnice_task_unavailable'; end if;
 v_pairs:=t.payload->'pairs';
 if exists(select 1 from jsonb_array_elements(v_pairs) x where
  jsonb_typeof(x->'left')<>'string' or jsonb_typeof(x->'right')<>'string'
  or length(trim(x->>'left'))=0 or length(trim(x->>'right'))=0) then
  raise exception 'spojnice_task_invalid';
 end if;
 if (select count(distinct lower(x->>'left')) from jsonb_array_elements(v_pairs) x)<>8
  or (select count(distinct lower(x->>'right')) from jsonb_array_elements(v_pairs) x)<>8 then
  raise exception 'spojnice_task_duplicate_terms';
 end if;
 select prompt into v_prompt from public.task_translations where task_id=t.id and locale='sr';
 if v_prompt is null then raise exception 'spojnice_translation_unavailable'; end if;
 update public.match_rounds set task_id=t.id,
  server_state=jsonb_build_object('pairs',v_pairs,'prompt',v_prompt,'pairCount',8),
  deadline_at=v_now+interval '50 seconds' where id=p_round_id;
 insert into public.spojnice_player_states(round_id,player_id,left_order,right_order)
 select p_round_id,pid,
  array(select i::smallint from generate_series(0,7) i order by random()),
  array(select i::smallint from generate_series(0,7) i order by random())
 from unnest(array[m.player_a,m.player_b]) as players(pid);
 return jsonb_build_object('started',true,'deadlineAt',v_now+interval '50 seconds');
end $$;

create or replace function public.spojnice_get_state(p_match_id uuid,p_round_id uuid,p_player_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; r public.match_rounds%rowtype; s public.spojnice_player_states%rowtype;
 v_other public.spojnice_player_states%rowtype; v_opponent uuid; v_now timestamptz:=clock_timestamp();
 v_left jsonb; v_right jsonb;
begin
 select * into m from public.matches where id=p_match_id and (player_a=p_player_id or player_b=p_player_id) for update;
 if not found then raise exception 'match_not_found'; end if;
 select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id for update;
 if not found or r.round_type<>'spojnice' then raise exception 'round_not_found'; end if;
 select * into s from public.spojnice_player_states where round_id=p_round_id and player_id=p_player_id for update;
 if not found then raise exception 'spojnice_not_started'; end if;
 if r.status='active' and v_now>=r.deadline_at then
  update public.spojnice_player_states set status='finished',updated_at=v_now where round_id=p_round_id and status='active';
  update public.match_rounds set status='finished',finished_at=v_now where id=p_round_id;
 end if;
 v_left:=(select jsonb_agg(jsonb_build_object('index',n-1,'label',r.server_state->'pairs'->s.left_order[n]->>'left') order by n)
   from generate_series(1,8) n where not (s.left_order[n]=any(s.used_left)));
 v_right:=(select jsonb_agg(jsonb_build_object('index',n-1,'label',r.server_state->'pairs'->s.right_order[n]->>'right') order by n)
   from generate_series(1,8) n where not (s.right_order[n]=any(s.matched_right)));
 v_opponent:=case when m.player_a=p_player_id then m.player_b else m.player_a end;
 select * into v_other from public.spojnice_player_states where round_id=p_round_id and player_id=v_opponent;
 select * into s from public.spojnice_player_states where round_id=p_round_id and player_id=p_player_id;
 return jsonb_build_object('roundStatus',(select status from public.match_rounds where id=p_round_id),
  'prompt',r.server_state->>'prompt',
  'leftItems',coalesce(v_left,'[]'::jsonb),'rightItems',coalesce(v_right,'[]'::jsonb),
  'usedLeft',to_jsonb(s.used_left),'matchedRight',to_jsonb(s.matched_right),
  'score',s.score,'status',s.status,'lastResult',s.last_result,
  'opponentScore',v_other.score,'opponentStatus',v_other.status,
  'deadlineAt',r.deadline_at,'serverNow',v_now);
end $$;

create or replace function public.spojnice_submit_pair(
 p_match_id uuid,p_round_id uuid,p_player_id uuid,p_idempotency_key uuid,
 p_left_index smallint,p_right_index smallint
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; r public.match_rounds%rowtype; s public.spojnice_player_states%rowtype;
 v_existing public.match_moves%rowtype; v_pairs jsonb; v_correct boolean; v_award integer:=0;
 v_now timestamptz:=clock_timestamp(); v_result jsonb; v_new_used smallint[]; v_left_actual smallint; v_right_actual smallint;
begin
 if p_left_index not between 0 and 7 or p_right_index not between 0 and 7 then raise exception 'invalid_pair_index'; end if;
 select * into m from public.matches where id=p_match_id and (player_a=p_player_id or player_b=p_player_id) for update;
 if not found or m.status<>'active' then raise exception 'match_not_found'; end if;
 select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id for update;
 if not found or r.round_type<>'spojnice' or r.status<>'active' then raise exception 'round_not_active'; end if;
 select * into v_existing from public.match_moves where round_id=p_round_id and player_id=p_player_id and idempotency_key=p_idempotency_key;
 if found then return jsonb_build_object('duplicate',true,'evaluation',v_existing.evaluation,'awardedPoints',v_existing.awarded_points); end if;
 select * into s from public.spojnice_player_states where round_id=p_round_id and player_id=p_player_id for update;
 if not found then raise exception 'spojnice_not_started'; end if;
 if s.status<>'active' then raise exception 'attempts_locked'; end if;
 if v_now>=r.deadline_at then raise exception 'deadline_passed'; end if;
 v_left_actual:=s.left_order[p_left_index+1];
 v_right_actual:=s.right_order[p_right_index+1];
 if v_left_actual=any(s.used_left) then raise exception 'left_item_already_used'; end if;
 if v_right_actual=any(s.matched_right) then raise exception 'right_item_already_matched'; end if;
 v_pairs:=r.server_state->'pairs';
 v_correct:=v_left_actual=v_right_actual;
 if v_correct then v_award:=6; end if;
 v_new_used:=array_append(s.used_left,v_left_actual);
 update public.spojnice_player_states set
  used_left=v_new_used,
  matched_right=case when v_correct then array_append(matched_right,v_right_actual) else matched_right end,
  score=score+v_award,
  status=case when cardinality(v_new_used)>=8 or cardinality(case when v_correct then array_append(s.matched_right,v_right_actual) else s.matched_right end)>=8 then 'finished' else 'active' end,
  last_result=jsonb_build_object('correct',v_correct,'awardedPoints',v_award),
  updated_at=v_now
 where round_id=p_round_id and player_id=p_player_id;
 insert into public.match_moves(round_id,player_id,idempotency_key,move_type,submitted_move,evaluation,awarded_points,accepted,received_at)
 values(p_round_id,p_player_id,p_idempotency_key,'spojnice_pair',
  jsonb_build_object('leftIndex',p_left_index,'rightIndex',p_right_index),
  jsonb_build_object('correct',v_correct),v_award,true,v_now);
 if v_award>0 then
  update public.matches set scores=jsonb_set(coalesce(scores,'{}'::jsonb),array[p_player_id::text],
   to_jsonb(coalesce((scores->>p_player_id::text)::integer,0)+v_award),true) where id=p_match_id;
 end if;
 if not exists(select 1 from public.spojnice_player_states where round_id=p_round_id and status='active') then
  update public.match_rounds set status='finished',finished_at=v_now where id=p_round_id;
 end if;
 return jsonb_build_object('duplicate',false,'correct',v_correct,'awardedPoints',v_award,'usedLeft',to_jsonb(v_new_used));
end $$;

revoke all on function public.spojnice_start_round(uuid,uuid) from public,anon,authenticated;
revoke all on function public.spojnice_get_state(uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function public.spojnice_submit_pair(uuid,uuid,uuid,uuid,smallint,smallint) from public,anon,authenticated;
grant execute on function public.spojnice_start_round(uuid,uuid) to service_role;
grant execute on function public.spojnice_get_state(uuid,uuid,uuid) to service_role;
grant execute on function public.spojnice_submit_pair(uuid,uuid,uuid,uuid,smallint,smallint) to service_role;
commit;
