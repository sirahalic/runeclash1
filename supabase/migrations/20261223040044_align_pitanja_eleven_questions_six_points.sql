CREATE OR REPLACE FUNCTION public.prepare_pitanja_round(p_match_id uuid, p_round_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
 m public.matches%rowtype;
 r public.match_rounds%rowtype;
 v_count integer;
 v_candidates integer;
begin
 select * into m from public.matches where id=p_match_id for update;
 if not found or m.status<>'active' then raise exception 'match_not_active'; end if;
 select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id for update;
 if not found or r.round_type<>'pitanja' or r.status<>'pending' then raise exception 'pitanja_round_not_pending'; end if;
 select count(*) into v_count from public.round_questions where round_id=p_round_id;
 if v_count=11 then return jsonb_build_object('status','prepared','duplicate',true,'questionCount',11); end if;
 if v_count<>0 then raise exception 'pitanja_partial_question_set'; end if;
 select count(*) into v_candidates from public.tasks t
 where t.round_type='pitanja' and t.active=true
  and (t.arena_scope='global' or (t.arena_scope=m.arena_scope and t.country_code is not distinct from m.country_code))
  and exists(select 1 from public.task_translations tr where tr.task_id=t.id and tr.locale='sr'
   and tr.answer_index between 0 and 3 and jsonb_typeof(tr.options)='array' and jsonb_array_length(tr.options)=4);
 if v_candidates<11 then return jsonb_build_object('status','waiting_for_content','availableQuestions',v_candidates); end if;
 insert into public.round_questions(round_id,question_index,task_id)
 select p_round_id,(row_number() over(order by random())-1)::smallint,chosen.id
 from (
  select t.id from public.tasks t
  where t.round_type='pitanja' and t.active=true
   and (t.arena_scope='global' or (t.arena_scope=m.arena_scope and t.country_code is not distinct from m.country_code))
   and exists(select 1 from public.task_translations tr where tr.task_id=t.id and tr.locale='sr'
    and tr.answer_index between 0 and 3 and jsonb_typeof(tr.options)='array' and jsonb_array_length(tr.options)=4)
  order by random() limit 11
 ) chosen;
 return jsonb_build_object('status','prepared','questionCount',11);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.start_pitanja_round(p_match_id uuid, p_round_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
 v_match public.matches%rowtype;
 v_round public.match_rounds%rowtype;
 v_first public.round_questions%rowtype;
 v_count integer;
 v_valid integer;
 v_now timestamptz;
begin
 select * into v_match from public.matches where id=p_match_id for update;
 if not found or v_match.status<>'active' then raise exception 'match_not_active' using errcode='22023'; end if;
 select * into v_round from public.match_rounds where id=p_round_id and match_id=p_match_id for update;
 if not found or v_round.round_type<>'pitanja' or v_round.status<>'active' then raise exception 'round_not_active' using errcode='22023'; end if;
 select count(*) into v_count from public.round_questions where round_id=p_round_id;
 select count(*) into v_valid from public.round_questions q
 join public.tasks t on t.id=q.task_id
 where q.round_id=p_round_id and t.round_type='pitanja' and t.active;
 if v_count<>11 or v_valid<>11 then raise exception 'pitanja_requires_eleven_active_tasks' using errcode='22023'; end if;
 if exists(select 1 from public.round_questions where round_id=p_round_id and status<>'pending') then
  raise exception 'round_already_started' using errcode='22023';
 end if;
 select * into v_first from public.round_questions where round_id=p_round_id and question_index=0 for update;
 if not found then raise exception 'first_question_missing' using errcode='22023'; end if;
 v_now:=clock_timestamp();
 update public.round_questions set status='active',started_at=v_now,deadline_at=v_now+interval '10 seconds' where id=v_first.id;
 return jsonb_build_object('started',true,'questionIndex',0,'deadlineAt',v_now+interval '10 seconds');
end;
$function$
;

CREATE OR REPLACE FUNCTION public.submit_question_answer(p_match_id uuid, p_round_id uuid, p_question_id uuid, p_player_id uuid, p_idempotency_key uuid, p_answer_index smallint, p_locale text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
 v_correct boolean;
 v_move_id bigint;
 v_evaluation jsonb;
 v_total integer;
begin
 if p_answer_index is null or p_answer_index<0 or p_answer_index>3 then raise exception 'invalid_answer' using errcode='22023'; end if;
 if p_locale is null or p_locale !~ '^[a-z]{2}(-[A-Z]{2})?$' then raise exception 'invalid_locale' using errcode='22023'; end if;
 select * into v_match from public.matches where id=p_match_id for update;
 if not found or v_match.status<>'active' or (v_match.player_a<>p_player_id and v_match.player_b<>p_player_id) then
  raise exception 'match_not_found' using errcode='42501';
 end if;
 select * into v_round from public.match_rounds where id=p_round_id and match_id=p_match_id for update;
 if not found or v_round.round_type<>'pitanja' or v_round.status<>'active' then raise exception 'round_not_active' using errcode='22023'; end if;
 select * into v_question from public.round_questions where id=p_question_id and round_id=p_round_id for update;
 if not found then raise exception 'question_not_found' using errcode='22023'; end if;
 select * into v_existing from public.match_moves
 where round_id=p_round_id and player_id=p_player_id and idempotency_key=p_idempotency_key;
 if found then
  return jsonb_build_object('moveId',v_existing.id,'awardedPoints',v_existing.awarded_points,
   'score',coalesce((v_existing.evaluation->>'scoreAfter')::integer,0),
   'correct',coalesce((v_existing.evaluation->>'correct')::boolean,false),'duplicate',true);
 end if;
 select * into v_existing from public.match_moves where question_id=p_question_id and player_id=p_player_id;
 if found then
  return jsonb_build_object('moveId',v_existing.id,'awardedPoints',v_existing.awarded_points,
   'score',coalesce((v_existing.evaluation->>'scoreAfter')::integer,0),
   'correct',coalesce((v_existing.evaluation->>'correct')::boolean,false),'duplicate',true);
 end if;
 v_now:=clock_timestamp();
 if v_question.status<>'active' or v_question.started_at is null or v_now>=v_question.deadline_at then
  raise exception 'question_deadline_passed' using errcode='22023';
 end if;
 select answer_index into v_correct_index from public.task_translations where task_id=v_question.task_id and locale=p_locale;
 if v_correct_index is null then raise exception 'question_translation_unavailable' using errcode='22023'; end if;
 v_correct:=p_answer_index=v_correct_index;
 v_awarded:=case when v_correct then 6 else 0 end;
 insert into public.match_round_player_scores(round_id,player_id,score)
 values(p_round_id,p_player_id,0) on conflict(round_id,player_id) do nothing;
 select score into v_old_score from public.match_round_player_scores
 where round_id=p_round_id and player_id=p_player_id for update;
 v_new_score:=greatest(0,least(66,v_old_score+v_awarded));
 v_awarded:=v_new_score-v_old_score;
 v_evaluation:=jsonb_build_object('correct',v_correct,'speedBonus',0,'scoreAfter',v_new_score);
 insert into public.match_moves(round_id,question_id,player_id,idempotency_key,move_type,submitted_move,evaluation,awarded_points,accepted,received_at)
 values(p_round_id,p_question_id,p_player_id,p_idempotency_key,'pitanja_answer',
  jsonb_build_object('answerIndex',p_answer_index,'locale',p_locale),v_evaluation,v_awarded,true,v_now)
 returning id into v_move_id;
 update public.match_round_player_scores set score=v_new_score,updated_at=v_now
 where round_id=p_round_id and player_id=p_player_id;
 v_total:=coalesce((v_match.scores->>p_player_id::text)::integer,0)+v_awarded;
 update public.matches set scores=jsonb_set(coalesce(scores,'{}'::jsonb),array[p_player_id::text],to_jsonb(greatest(0,v_total)),true)
 where id=p_match_id;
 return jsonb_build_object('moveId',v_move_id,'awardedPoints',v_awarded,'score',v_new_score,
  'correct',v_correct,'speedBonus',0,'duplicate',false);
end;
$function$
;
