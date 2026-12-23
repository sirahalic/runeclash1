-- RuneClash MemoryStrike: authoritative three-level memory engine.
-- Apply to a dedicated Supabase test project before production.
begin;

create table if not exists public.memorystrike_player_states (
  round_id uuid not null references public.match_rounds(id) on delete cascade,
  player_id uuid not null references public.players(id) on delete cascade,
  level_index smallint not null default 0 check (level_index between 0 and 3),
  question_index smallint not null default 0 check (question_index between 0 and 2),
  phase text not null default 'display' check (phase in ('display','question','finished')),
  deadline_at timestamptz,
  total_score integer not null default 0 check (total_score between 0 and 60),
  completed_levels smallint[] not null default '{}',
  status text not null default 'active' check (status in ('active','finished')),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (round_id, player_id)
);
alter table public.memorystrike_player_states enable row level security;
revoke all on public.memorystrike_player_states from anon, authenticated;

create or replace function public.memorystrike_build_level(p_level smallint)
returns jsonb language plpgsql volatile security definer set search_path=public,pg_temp as $$
declare
  v_rows integer; v_cols integer; v_display integer; v_answer integer;
  v_pool text[] := array['🦉','🐉','⚡','🌙','☀️','💎','🔥','🍀','🗝️','👑','🌊','🪐','🦊','🎯','🌸','🛡️','🧿','🪬','🦋','🦂','🐺','🦚','🪷','🍄','🧭','⏳','🎭','🪄','🧬','🪸','🪶','🪙','🧩','🛸','🦜','♜','♞','♝','♛','♚','⚔️','🏹','🗡️','🪓','🧪','🔮','🧫','🦅','🦁','🐍'];
  v_board text[]; v_tasks jsonb := '[]'::jsonb; v_options text[];
  v_index integer; v_symbol text; v_answer_text text; v_coords text[];
  v_task integer; v_row integer; v_col integer;
begin
  if p_level=0 then v_rows:=4; v_cols:=4; v_display:=12; v_answer:=18;
  elsif p_level=1 then v_rows:=4; v_cols:=5; v_display:=20; v_answer:=25;
  elsif p_level=2 then v_rows:=5; v_cols:=5; v_display:=30; v_answer:=35;
  else raise exception 'invalid_memorystrike_level'; end if;

  select array_agg(s order by random()) into v_board
  from (select s from unnest(v_pool) s order by random() limit v_rows*v_cols) picked;

  -- Task 1: identify the cell where a displayed symbol appeared.
  v_index:=1+floor(random()*(v_rows*v_cols))::integer;
  v_symbol:=v_board[v_index];
  v_answer_text:=chr(65+((v_index-1)/v_cols))||(((v_index-1)%v_cols)+1)::text;
  select array_agg(c order by random()) into v_coords from (
    select chr(65+((n-1)/v_cols))||(((n-1)%v_cols)+1)::text c
    from generate_series(1,v_rows*v_cols) n
    where n<>v_index order by random() limit 3
  ) choices;
  v_options:=array_prepend(v_answer_text,v_coords);
  select array_agg(o order by random()) into v_options from unnest(v_options) o;
  v_tasks:=v_tasks||jsonb_build_array(jsonb_build_object(
    'prompt','U kom polju se nalazio simbol?','subject',v_symbol,'options',to_jsonb(v_options)));

  -- Task 2: recall the symbol occupying a named cell.
  v_index:=1+floor(random()*(v_rows*v_cols))::integer;
  v_symbol:=v_board[v_index];
  v_answer_text:=chr(65+((v_index-1)/v_cols))||(((v_index-1)%v_cols)+1)::text;
  select array_agg(s order by random()) into v_options from (
    select s from unnest(v_board) s where s<>v_symbol order by random() limit 3
  ) choices;
  v_options:=array_append(v_options,v_symbol);
  select array_agg(o order by random()) into v_options from unnest(v_options) o;
  v_tasks:=v_tasks||jsonb_build_array(jsonb_build_object(
    'prompt','Koji simbol je bio na polju '||v_answer_text||'?','subject','📍 '||v_answer_text,'options',to_jsonb(v_options)));

  -- Task 3: recall the row containing a displayed symbol.
  v_index:=1+floor(random()*(v_rows*v_cols))::integer;
  v_symbol:=v_board[v_index];
  v_row:=ceil(v_index::numeric/v_cols)::integer;
  v_answer_text:='Red '||v_row;
  select array_agg('Red '||n order by random()) into v_options
  from (select n from generate_series(1,v_rows) n where n<>v_row order by random() limit 3) choices;
  v_options:=array_append(v_options,v_answer_text);
  select array_agg(o order by random()) into v_options from unnest(v_options) o;
  v_tasks:=v_tasks||jsonb_build_array(jsonb_build_object(
    'prompt','U kom redu se nalazio simbol?','subject',v_symbol,'options',to_jsonb(v_options)));

  return jsonb_build_object('rows',v_rows,'cols',v_cols,'displaySeconds',v_display,
    'answerSeconds',v_answer,'points',(p_level+1)*10,'board',to_jsonb(v_board),'tasks',v_tasks);
end $$;

create or replace function public.memorystrike_start_round(p_match_id uuid,p_round_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; r public.match_rounds%rowtype; v_levels jsonb; v_now timestamptz:=clock_timestamp();
begin
  select * into m from public.matches where id=p_match_id for update;
  if not found or m.status<>'active' or m.player_a is null or m.player_b is null then raise exception 'match_not_active'; end if;
  select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id for update;
  if not found or r.round_type<>'memorystrike' or r.status<>'active' then raise exception 'round_not_active'; end if;
  if r.server_state<>'{}'::jsonb then raise exception 'round_already_started'; end if;
  v_levels:=jsonb_build_array(public.memorystrike_build_level(0),public.memorystrike_build_level(1),public.memorystrike_build_level(2));
  update public.match_rounds set server_state=jsonb_build_object('levels',v_levels),
    started_at=v_now,deadline_at=v_now+interval '296 seconds' where id=p_round_id;
  insert into public.memorystrike_player_states(round_id,player_id,level_index,question_index,phase,deadline_at)
  values(p_round_id,m.player_a,0,0,'display',v_now+interval '12 seconds'),
        (p_round_id,m.player_b,0,0,'display',v_now+interval '12 seconds');
  return jsonb_build_object('started',true,'deadlineAt',v_now+interval '296 seconds');
end $$;

create unique index if not exists memorystrike_one_answer_per_task
on public.match_moves(round_id,player_id,((submitted_move->>'levelIndex')),((submitted_move->>'questionIndex')))
where move_type='memorystrike_answer';

create or replace function public.memorystrike_get_state(p_match_id uuid,p_round_id uuid,p_player_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; r public.match_rounds%rowtype; s public.memorystrike_player_states%rowtype;
v_level jsonb; v_task jsonb; v_now timestamptz:=clock_timestamp(); v_opponent uuid; v_other public.memorystrike_player_states%rowtype;
v_score integer:=0; v_opponent_score integer:=0; v_phase_changed boolean:=false;
begin
 select * into m from public.matches where id=p_match_id and (player_a=p_player_id or player_b=p_player_id);
 if not found then raise exception 'match_not_found'; end if;
 select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id;
 if not found or r.round_type<>'memorystrike' then raise exception 'round_not_found'; end if;
 select * into s from public.memorystrike_player_states where round_id=p_round_id and player_id=p_player_id for update;
 if not found then raise exception 'memorystrike_not_started'; end if;

 if s.status='active' and s.deadline_at is not null and v_now>=s.deadline_at then
   if s.phase='display' then
     update public.memorystrike_player_states set phase='question',question_index=0,
       deadline_at=v_now+((r.server_state->'levels'->s.level_index->>'answerSeconds')::integer*interval '1 second'),
       updated_at=v_now where round_id=p_round_id and player_id=p_player_id returning * into s;
   elsif s.phase='question' then
     if s.level_index<2 then
       update public.memorystrike_player_states set level_index=level_index+1,question_index=0,phase='display',
         deadline_at=v_now+((r.server_state->'levels'->(s.level_index+1)->>'displaySeconds')::integer*interval '1 second'),
         updated_at=v_now where round_id=p_round_id and player_id=p_player_id returning * into s;
     else
       update public.memorystrike_player_states set status='finished',phase='finished',deadline_at=null,updated_at=v_now
       where round_id=p_round_id and player_id=p_player_id returning * into s;
     end if;
   end if;
 end if;

 v_opponent:=case when m.player_a=p_player_id then m.player_b else m.player_a end;
 select * into v_other from public.memorystrike_player_states where round_id=p_round_id and player_id=v_opponent;
 select coalesce((select score from public.match_round_player_scores where round_id=p_round_id and player_id=p_player_id),0),
        coalesce((select score from public.match_round_player_scores where round_id=p_round_id and player_id=v_opponent),0)
 into v_score,v_opponent_score;
 if s.status='active' then
   v_level:=r.server_state->'levels'->s.level_index;
   if s.phase='display' then
     return jsonb_build_object('roundStatus',r.status,'phase','display','levelIndex',s.level_index,
       'levelName',case s.level_index when 0 then 'Početnik' when 1 then 'Izazov' else 'Majstor' end,
       'rows',v_level->'rows','cols',v_level->'cols','board',v_level->'board',
       'deadlineAt',s.deadline_at,'totalScore',s.total_score,'roundScore',v_score,'opponentScore',v_opponent_score);
   end if;
   v_task:=v_level->'tasks'->s.question_index;
   return jsonb_build_object('roundStatus',r.status,'phase','question','levelIndex',s.level_index,
     'questionIndex',s.question_index,'levelName',case s.level_index when 0 then 'Početnik' when 1 then 'Izazov' else 'Majstor' end,
     'prompt',v_task->'prompt','subject',v_task->'subject','options',v_task->'options',
     'deadlineAt',s.deadline_at,'totalScore',s.total_score,'roundScore',v_score,'opponentScore',v_opponent_score);
 end if;
 if s.status='finished' and v_other.status='finished' then
   update public.match_rounds set status='finished',finished_at=v_now where id=p_round_id and status='active';
 end if;
 return jsonb_build_object('roundStatus',case when s.status='finished' and v_other.status='finished' then 'finished' else r.status end,
   'phase','finished','totalScore',s.total_score,'roundScore',v_score,'opponentScore',v_opponent_score);
end $$;

create or replace function public.memorystrike_submit_answer(
 p_match_id uuid,p_round_id uuid,p_player_id uuid,p_idempotency_key uuid,p_level_index smallint,p_question_index smallint,p_answer_index smallint
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; r public.match_rounds%rowtype; s public.memorystrike_player_states%rowtype;
v_task jsonb; v_options jsonb; v_now timestamptz:=clock_timestamp(); v_correct boolean; v_move public.match_moves%rowtype;
v_points integer:=0; v_new_score integer; v_opponent uuid;
begin
 if p_idempotency_key is null or p_level_index not between 0 and 2 or p_question_index not between 0 and 2 or p_answer_index not between 0 and 3 then raise exception 'invalid_move'; end if;
 select * into m from public.matches where id=p_match_id for update;
 if not found or m.status<>'active' or p_player_id not in(m.player_a,m.player_b) then raise exception 'match_not_found'; end if;
 select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id for update;
 if not found or r.round_type<>'memorystrike' or r.status<>'active' then raise exception 'round_not_active'; end if;
 select * into v_move from public.match_moves where round_id=p_round_id and player_id=p_player_id and idempotency_key=p_idempotency_key;
 if found then return jsonb_build_object('duplicate',true,'correct',coalesce((v_move.evaluation->>'correct')::boolean,false),'awardedPoints',v_move.awarded_points,'score',coalesce((v_move.evaluation->>'scoreAfter')::integer,0)); end if;
 select * into v_move from public.match_moves where round_id=p_round_id and player_id=p_player_id and move_type='memorystrike_answer'
  and submitted_move->>'levelIndex'=p_level_index::text and submitted_move->>'questionIndex'=p_question_index::text;
 if found then return jsonb_build_object('duplicate',true,'correct',coalesce((v_move.evaluation->>'correct')::boolean,false),'awardedPoints',v_move.awarded_points,'score',coalesce((v_move.evaluation->>'scoreAfter')::integer,0)); end if;
 select * into s from public.memorystrike_player_states where round_id=p_round_id and player_id=p_player_id for update;
 if not found or s.status<>'active' or s.phase<>'question' or s.level_index<>p_level_index or s.question_index<>p_question_index then raise exception 'memorystrike_task_unavailable'; end if;
 if v_now>=s.deadline_at then raise exception 'memorystrike_deadline_passed'; end if;
 v_task:=r.server_state->'levels'->p_level_index->'tasks'->p_question_index;
 v_options:=v_task->'options';
 if jsonb_array_length(v_options)<>4 then raise exception 'memorystrike_task_invalid'; end if;
 -- Correct option is retained only in server_state; it is reconstructed from the board and task.
 if p_question_index=0 then
   v_correct:=v_options->>p_answer_index=(select chr(65+((n-1)/((r.server_state->'levels'->p_level_index->>'cols')::integer)))||(((n-1)%((r.server_state->'levels'->p_level_index->>'cols')::integer))+1)::text
     from generate_series(1,((r.server_state->'levels'->p_level_index->>'rows')::integer)*((r.server_state->'levels'->p_level_index->>'cols')::integer)) n
     where (r.server_state->'levels'->p_level_index->'board'->>(n-1))=v_task->>'subject' limit 1);
 elsif p_question_index=1 then
   v_correct:=v_options->>p_answer_index=(r.server_state->'levels'->p_level_index->'board'->>(
     (ascii(substring(v_task->>'prompt' from 'polju ([A-Z])'))-65)*((r.server_state->'levels'->p_level_index->>'cols')::integer)
     + substring(v_task->>'prompt' from '([0-9]+)\?')::integer-1));
 else
   v_correct:=v_options->>p_answer_index='Red '||(
     select ceil(n::numeric/((r.server_state->'levels'->p_level_index->>'cols')::integer))::integer
     from generate_series(1,((r.server_state->'levels'->p_level_index->>'rows')::integer)*((r.server_state->'levels'->p_level_index->>'cols')::integer)) n
     where (r.server_state->'levels'->p_level_index->'board'->>(n-1))=v_task->>'subject' limit 1);
 end if;
 if v_correct then
   if p_question_index<2 then
     update public.memorystrike_player_states set question_index=question_index+1,
       deadline_at=v_now+((r.server_state->'levels'->p_level_index->>'answerSeconds')::integer*interval '1 second'),
       updated_at=v_now where round_id=p_round_id and player_id=p_player_id;
   else
     v_points:=(p_level_index+1)*10;
     v_new_score:=least(60,s.total_score+v_points);
     update public.memorystrike_player_states set total_score=v_new_score,completed_levels=array_append(completed_levels,p_level_index),
       level_index=case when p_level_index<2 then p_level_index+1 else 3 end,
       question_index=0,phase=case when p_level_index<2 then 'display' else 'finished' end,
       status=case when p_level_index<2 then 'active' else 'finished' end,
       deadline_at=case when p_level_index<2 then v_now+((r.server_state->'levels'->(p_level_index+1)->>'displaySeconds')::integer*interval '1 second') else null end,
       updated_at=v_now where round_id=p_round_id and player_id=p_player_id;
     insert into public.match_round_player_scores(round_id,player_id,score) values(p_round_id,p_player_id,v_new_score)
       on conflict(round_id,player_id) do update set score=excluded.score,updated_at=v_now;
     update public.matches set scores=jsonb_set(coalesce(scores,'{}'::jsonb),array[p_player_id::text],
       to_jsonb(greatest(0,coalesce((scores->>p_player_id::text)::integer,0)+v_points)),true) where id=p_match_id;
   end if;
 else
   update public.memorystrike_player_states set level_index=case when p_level_index<2 then p_level_index+1 else 3 end,
     question_index=0,phase=case when p_level_index<2 then 'display' else 'finished' end,
     status=case when p_level_index<2 then 'active' else 'finished' end,
     deadline_at=case when p_level_index<2 then v_now+((r.server_state->'levels'->(p_level_index+1)->>'displaySeconds')::integer*interval '1 second') else null end,
     updated_at=v_now where round_id=p_round_id and player_id=p_player_id;
 end if;
 insert into public.match_moves(round_id,player_id,idempotency_key,move_type,submitted_move,evaluation,awarded_points,accepted,received_at)
 values(p_round_id,p_player_id,p_idempotency_key,'memorystrike_answer',
   jsonb_build_object('levelIndex',p_level_index,'questionIndex',p_question_index,'answerIndex',p_answer_index),
   jsonb_build_object('correct',v_correct,'scoreAfter',coalesce((select total_score from public.memorystrike_player_states where round_id=p_round_id and player_id=p_player_id),0)),
   v_points,true,v_now);
 return jsonb_build_object('duplicate',false,'correct',v_correct,'awardedPoints',v_points,
   'score',coalesce((select total_score from public.memorystrike_player_states where round_id=p_round_id and player_id=p_player_id),0));
end $$;

revoke all on function public.memorystrike_build_level(smallint) from public,anon,authenticated;
revoke all on function public.memorystrike_start_round(uuid,uuid) from public,anon,authenticated;
revoke all on function public.memorystrike_get_state(uuid,uuid,uuid) from public,anon,authenticated;
revoke all on function public.memorystrike_submit_answer(uuid,uuid,uuid,uuid,smallint,smallint,smallint) from public,anon,authenticated;
grant execute on function public.memorystrike_start_round(uuid,uuid) to service_role;
grant execute on function public.memorystrike_get_state(uuid,uuid,uuid) to service_role;
grant execute on function public.memorystrike_submit_answer(uuid,uuid,uuid,uuid,smallint,smallint,smallint) to service_role;
comment on table public.memorystrike_player_states is 'Per-player authoritative MemoryStrike phase, deadlines and one-time level scoring.';
commit;
