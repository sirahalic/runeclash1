-- RuneClash Kombinacije: server-authoritative Mastermind-style round.
begin;

create table if not exists public.kombinacije_player_states (
  round_id uuid not null references public.match_rounds(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  attempts smallint not null default 0 check (attempts between 0 and 7),
  status text not null default 'active' check (status in ('active','solved','failed')),
  score integer not null default 0 check (score between 0 and 60),
  last_feedback jsonb,
  updated_at timestamptz not null default clock_timestamp(),
  primary key(round_id,player_id)
);
alter table public.kombinacije_player_states enable row level security;
revoke all on public.kombinacije_player_states from anon,authenticated;

create or replace function public.kombinacije_start_round(p_match_id uuid,p_round_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; r public.match_rounds%rowtype; t public.tasks%rowtype;
 v_secret jsonb; v_symbols jsonb; v_now timestamptz:=clock_timestamp(); v_prompt text;
begin
 select * into m from public.matches where id=p_match_id for update;
 if not found or m.status<>'active' or m.player_a is null or m.player_b is null then raise exception 'match_not_active'; end if;
 select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id for update;
 if not found or r.round_type<>'kombinacije' or r.status<>'active' then raise exception 'round_not_active'; end if;
 if r.server_state<>'{}'::jsonb then
  if exists(select 1 from public.kombinacije_player_states where round_id=p_round_id) then
   return jsonb_build_object('started',true,'duplicate',true,'deadlineAt',r.deadline_at);
  end if;
  raise exception 'round_already_started';
 end if;
 select * into t from public.tasks
 where round_type='kombinacije' and active=true
  and (arena_scope='global' or (arena_scope=m.arena_scope and (country_code is not distinct from m.country_code)))
 order by random() limit 1;
 if not found then raise exception 'kombinacije_task_unavailable'; end if;
 v_secret:=t.payload->'secret_indices'; v_symbols:=t.payload->'symbols';
 if jsonb_typeof(v_secret)<>'array' or jsonb_array_length(v_secret)<>4
  or jsonb_typeof(v_symbols)<>'array' or jsonb_array_length(v_symbols)<2 then
  raise exception 'kombinacije_task_invalid';
 end if;
 select prompt into v_prompt from public.task_translations where task_id=t.id and locale='sr';
 if v_prompt is null then raise exception 'kombinacije_translation_unavailable'; end if;
 update public.match_rounds set task_id=t.id,
  server_state=jsonb_build_object('symbols',v_symbols,'secret',v_secret,'prompt',v_prompt,'maxAttempts',7),
  deadline_at=v_now+interval '60 seconds' where id=p_round_id;
 insert into public.kombinacije_player_states(round_id,player_id)
 values(p_round_id,m.player_a),(p_round_id,m.player_b);
 return jsonb_build_object('started',true,'deadlineAt',v_now+interval '60 seconds');
end $$;

create or replace function public.kombinacije_get_state(p_match_id uuid,p_round_id uuid,p_player_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; r public.match_rounds%rowtype; s public.kombinacije_player_states%rowtype;
 v_opponent uuid; v_other public.kombinacije_player_states%rowtype; v_now timestamptz:=clock_timestamp();
begin
 select * into m from public.matches where id=p_match_id and (player_a=p_player_id or player_b=p_player_id) for update;
 if not found then raise exception 'match_not_found'; end if;
 select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id for update;
 if not found or r.round_type<>'kombinacije' then raise exception 'round_not_found'; end if;
 select * into s from public.kombinacije_player_states where round_id=p_round_id and player_id=p_player_id for update;
 if not found then raise exception 'kombinacije_not_started'; end if;
 if r.status='active' and v_now>=r.deadline_at then
  update public.kombinacije_player_states set status=case when status='active' then 'failed' else status end,updated_at=v_now where round_id=p_round_id;
  update public.match_rounds set status='finished',finished_at=v_now where id=p_round_id;
 end if;
 v_opponent:=case when m.player_a=p_player_id then m.player_b else m.player_a end;
 select * into s from public.kombinacije_player_states where round_id=p_round_id and player_id=p_player_id;
 select * into v_other from public.kombinacije_player_states where round_id=p_round_id and player_id=v_opponent;
 return jsonb_build_object('roundStatus',(select status from public.match_rounds where id=p_round_id),
  'symbols',r.server_state->'symbols','prompt',r.server_state->>'prompt',
  'attempts',s.attempts,'maxAttempts',7,'playerStatus',s.status,'score',s.score,
  'lastFeedback',s.last_feedback,'opponentStatus',v_other.status,'opponentScore',v_other.score,
  'deadlineAt',r.deadline_at,'serverNow',v_now);
end $$;

create or replace function public.kombinacije_submit_guess(
 p_match_id uuid,p_round_id uuid,p_player_id uuid,p_idempotency_key uuid,p_guess smallint[]
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; r public.match_rounds%rowtype; s public.kombinacije_player_states%rowtype;
 v_existing public.match_moves%rowtype; v_secret smallint[]; v_symbols jsonb; v_exact integer:=0; v_misplaced integer:=0;
 v_secret_left integer[]; v_guess_left integer[]; v_i integer; v_match_idx integer; v_hit boolean:=false; v_award integer:=0;
 v_now timestamptz:=clock_timestamp(); v_feedback jsonb; v_new_status text;
begin
 if p_guess is null or cardinality(p_guess)<>4 then raise exception 'invalid_guess'; end if;
 select * into m from public.matches where id=p_match_id and (player_a=p_player_id or player_b=p_player_id) for update;
 if not found or m.status<>'active' then raise exception 'match_not_found'; end if;
 select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id for update;
 if not found or r.round_type<>'kombinacije' or r.status<>'active' then raise exception 'round_not_active'; end if;
 select * into v_existing from public.match_moves where round_id=p_round_id and player_id=p_player_id and idempotency_key=p_idempotency_key;
 if found then return jsonb_build_object('duplicate',true,'evaluation',v_existing.evaluation,'awardedPoints',v_existing.awarded_points); end if;
 select * into s from public.kombinacije_player_states where round_id=p_round_id and player_id=p_player_id for update;
 if not found then raise exception 'kombinacije_not_started'; end if;
 if s.status<>'active' then raise exception 'attempts_locked'; end if;
 if v_now>=r.deadline_at then raise exception 'deadline_passed'; end if;
 v_symbols:=r.server_state->'symbols';
 if exists(select 1 from unnest(p_guess) x where x<0 or x>=jsonb_array_length(v_symbols)) then raise exception 'invalid_guess'; end if;
 v_secret:=array(select jsonb_array_elements_text(r.server_state->'secret')::smallint);
 for v_i in 1..4 loop
  if p_guess[v_i]=v_secret[v_i] then v_exact:=v_exact+1;
  else v_secret_left:=array_append(v_secret_left,v_secret[v_i]); v_guess_left:=array_append(v_guess_left,p_guess[v_i]); end if;
 end loop;
 foreach v_i in array coalesce(v_guess_left,'{}'::integer[]) loop
  v_match_idx:=array_position(v_secret_left,v_i);
  if v_match_idx is not null then
   v_misplaced:=v_misplaced+1;
   v_secret_left[v_match_idx]:=-1;
  end if;
 end loop;
 v_hit:=v_exact=4;
 if v_hit then v_award:=case when s.attempts<1 then 60 when s.attempts<2 then 60 else greatest(0,60-8*(s.attempts+1-2)) end; end if;
 v_new_status:=case when v_hit then 'solved' when s.attempts+1>=7 then 'failed' else 'active' end;
 v_feedback:=jsonb_build_object('exact',v_exact,'misplaced',v_misplaced,'attempt',s.attempts+1,'solved',v_hit);
 update public.kombinacije_player_states set attempts=attempts+1,status=v_new_status,score=v_award,last_feedback=v_feedback,updated_at=v_now
 where round_id=p_round_id and player_id=p_player_id;
 insert into public.match_moves(round_id,player_id,idempotency_key,move_type,submitted_move,evaluation,awarded_points,accepted,received_at)
 values(p_round_id,p_player_id,p_idempotency_key,'kombinacije_guess',jsonb_build_object('guess',to_jsonb(p_guess)),v_feedback,v_award,true,v_now);
 if v_award>0 then
  update public.matches set scores=jsonb_set(coalesce(scores,'{}'::jsonb),array[p_player_id::text],
   to_jsonb(coalesce((scores->>p_player_id::text)::integer,0)+v_award),true) where id=p_match_id;
 end if;
 if not exists(select 1 from public.kombinacije_player_states where round_id=p_round_id and status='active') then
  update public.match_rounds set status='finished',finished_at=v_now where id=p_round_id;
 end if;
 return jsonb_build_object('duplicate',false,'feedback',v_feedback,'awardedPoints',v_award,'attempts',s.attempts+1,'playerStatus',v_new_status);
end $$;

revoke all on function public.kombinacije_start_round(uuid,uuid) from public,anon,authenticated;
revoke all on function public.kombinacije_get_state(uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function public.kombinacije_submit_guess(uuid,uuid,uuid,uuid,smallint[]) from public,anon,authenticated;
grant execute on function public.kombinacije_start_round(uuid,uuid) to service_role;
grant execute on function public.kombinacije_get_state(uuid,uuid,uuid) to service_role;
grant execute on function public.kombinacije_submit_guess(uuid,uuid,uuid,uuid,smallint[]) to service_role;
comment on table public.kombinacije_player_states is 'Private per-player attempt state for the server-authoritative Kombinacije engine.';
commit;
