-- RuneClash sudden-death questions for tied 1v1 matches.
begin;
create table if not exists public.match_tiebreak_questions(
 match_id uuid not null references public.matches(id) on delete cascade,
 question_index integer not null check(question_index>=0),
 task_id text not null references public.tasks(id),
 status text not null default 'active' check(status in('active','finished')),
 started_at timestamptz not null,
 deadline_at timestamptz not null,
 finished_at timestamptz,
 primary key(match_id,question_index),
 check(deadline_at=started_at+interval '10 seconds')
);
create table if not exists public.match_tiebreak_answers(
 match_id uuid not null,
 question_index integer not null,
 player_id uuid not null references public.players(id) on delete cascade,
 idempotency_key uuid not null,
 answer_index smallint not null check(answer_index between 0 and 3),
 correct boolean not null,
 received_at timestamptz not null,
 primary key(match_id,question_index,player_id),
 unique(match_id,question_index,player_id,idempotency_key),
 foreign key(match_id,question_index) references public.match_tiebreak_questions(match_id,question_index) on delete cascade
);
alter table public.match_tiebreak_questions enable row level security;
alter table public.match_tiebreak_answers enable row level security;
revoke all on public.match_tiebreak_questions,public.match_tiebreak_answers from anon,authenticated;

create or replace function public.advance_match_tiebreak(p_match_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; q public.match_tiebreak_questions%rowtype; a public.match_tiebreak_answers%rowtype; b public.match_tiebreak_answers%rowtype;
 v_now timestamptz:=clock_timestamp(); v_index integer; v_task public.tasks%rowtype; v_winner uuid; v_a_count integer; v_b_count integer;
begin
 select * into m from public.matches where id=p_match_id for update;
 if not found or m.status<>'active' then return jsonb_build_object('status',coalesce(m.status,'not_found')); end if;
 if exists(select 1 from public.match_rounds where match_id=p_match_id and status<>'finished') then
  return jsonb_build_object('status','waiting_for_rounds');
 end if;
 loop
  select * into q from public.match_tiebreak_questions where match_id=p_match_id and status='active' order by question_index desc limit 1 for update;
  if found then
   select * into a from public.match_tiebreak_answers where match_id=p_match_id and question_index=q.question_index and player_id=m.player_a;
   select * into b from public.match_tiebreak_answers where match_id=p_match_id and question_index=q.question_index and player_id=m.player_b;
   if ((a.player_id is not null and b.player_id is not null) or v_now>=q.deadline_at) then
    if coalesce(a.correct,false) and coalesce(b.correct,false) and a.received_at<b.received_at then v_winner:=m.player_a;
    elsif coalesce(a.correct,false) and coalesce(b.correct,false) and b.received_at<a.received_at then v_winner:=m.player_b;
    elsif coalesce(a.correct,false) and not coalesce(b.correct,false) then v_winner:=m.player_a;
    elsif coalesce(b.correct,false) and not coalesce(a.correct,false) then v_winner:=m.player_b;
    end if;
    update public.match_tiebreak_questions set status='finished',finished_at=v_now where match_id=p_match_id and question_index=q.question_index;
    if v_winner is not null then
     update public.matches set status='finished',finished_at=v_now,winner_id=v_winner,finish_reason='tiebreak' where id=p_match_id;
     return jsonb_build_object('status','finished','winnerId',v_winner,'finishReason','tiebreak','questionIndex',q.question_index);
    end if;
   else
    return jsonb_build_object('status','tie_break','questionId',q.task_id,'questionIndex',q.question_index,'deadlineAt',q.deadline_at);
   end if;
  end if;

  select coalesce(max(question_index),-1)+1 into v_index from public.match_tiebreak_questions where match_id=p_match_id;
  select * into v_task from public.tasks t
   where t.round_type='pitanja' and t.active=true
    and exists(select 1 from public.task_translations tr where tr.task_id=t.id and tr.locale='sr'
      and tr.answer_index between 0 and 3 and jsonb_typeof(tr.options)='array' and jsonb_array_length(tr.options)=4)
    and not exists(select 1 from public.match_tiebreak_questions used where used.match_id=p_match_id and used.task_id=t.id)
   order by random() limit 1;
  if not found then
   select * into v_task from public.tasks t
    where t.round_type='pitanja' and t.active=true
     and exists(select 1 from public.task_translations tr where tr.task_id=t.id and tr.locale='sr'
      and tr.answer_index between 0 and 3 and jsonb_typeof(tr.options)='array' and jsonb_array_length(tr.options)=4)
    order by random() limit 1;
  end if;
  if not found then return jsonb_build_object('status','waiting_for_tiebreak_content'); end if;
  insert into public.match_tiebreak_questions(match_id,question_index,task_id,started_at,deadline_at)
  values(p_match_id,v_index,v_task.id,v_now,v_now+interval '10 seconds');
  return jsonb_build_object('status','tie_break','questionId',v_task.id,'questionIndex',v_index,'deadlineAt',v_now+interval '10 seconds');
 end loop;
end $$;

create or replace function public.get_match_tiebreak_state(p_match_id uuid,p_player_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; q public.match_tiebreak_questions%rowtype; tr public.task_translations%rowtype;
 v_opponent uuid; v_my_answer public.match_tiebreak_answers%rowtype; v_other_answer public.match_tiebreak_answers%rowtype; v_advance jsonb; v_now timestamptz:=clock_timestamp();
begin
 select * into m from public.matches where id=p_match_id and (player_a=p_player_id or player_b=p_player_id) for update;
 if not found then raise exception 'match_not_found'; end if;
 v_advance:=public.advance_match_tiebreak(p_match_id);
 if v_advance->>'status'<>'tie_break' then return v_advance||jsonb_build_object('matchId',p_match_id); end if;
 select * into q from public.match_tiebreak_questions where match_id=p_match_id and status='active' order by question_index desc limit 1;
 select * into tr from public.task_translations where task_id=q.task_id and locale='sr';
 v_opponent:=case when m.player_a=p_player_id then m.player_b else m.player_a end;
 select * into v_my_answer from public.match_tiebreak_answers where match_id=p_match_id and question_index=q.question_index and player_id=p_player_id;
 select * into v_other_answer from public.match_tiebreak_answers where match_id=p_match_id and question_index=q.question_index and player_id=v_opponent;
 return jsonb_build_object('status','tie_break','matchId',p_match_id,'questionId',q.task_id,'questionIndex',q.question_index,
  'prompt',tr.prompt,'options',tr.options,'deadlineAt',q.deadline_at,'serverNow',v_now,
  'hasAnswered',v_my_answer.player_id is not null,'opponentAnswered',v_other_answer.player_id is not null);
end $$;

create or replace function public.submit_match_tiebreak_answer(p_match_id uuid,p_player_id uuid,p_idempotency_key uuid,p_answer_index smallint)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; q public.match_tiebreak_questions%rowtype; tr public.task_translations%rowtype;
 old public.match_tiebreak_answers%rowtype; v_now timestamptz:=clock_timestamp(); v_correct boolean; v_result jsonb;
begin
 if p_answer_index not between 0 and 3 then raise exception 'invalid_answer'; end if;
 select * into m from public.matches where id=p_match_id and (player_a=p_player_id or player_b=p_player_id) for update;
 if not found or m.status<>'active' then raise exception 'match_not_found'; end if;
 v_result:=public.advance_match_tiebreak(p_match_id);
 if v_result->>'status'<>'tie_break' then return v_result; end if;
 select * into q from public.match_tiebreak_questions where match_id=p_match_id and status='active' order by question_index desc limit 1 for update;
 if not found or v_now>=q.deadline_at then raise exception 'tiebreak_deadline_passed'; end if;
 select * into old from public.match_tiebreak_answers where match_id=p_match_id and question_index=q.question_index and player_id=p_player_id;
 if found then return jsonb_build_object('duplicate',true,'correct',old.correct); end if;
 select * into tr from public.task_translations where task_id=q.task_id and locale='sr';
 v_correct:=p_answer_index=tr.answer_index;
 insert into public.match_tiebreak_answers(match_id,question_index,player_id,idempotency_key,answer_index,correct,received_at)
 values(p_match_id,q.question_index,p_player_id,p_idempotency_key,p_answer_index,v_correct,v_now);
 v_result:=public.advance_match_tiebreak(p_match_id);
 return jsonb_build_object('accepted',true,'correct',v_correct,'status',v_result->>'status','winnerId',v_result->>'winnerId');
end $$;

revoke all on function public.advance_match_tiebreak(uuid) from public,anon,authenticated;
revoke all on function public.get_match_tiebreak_state(uuid,uuid) from public,anon,authenticated;
revoke all on function public.submit_match_tiebreak_answer(uuid,uuid,uuid,smallint) from public,anon,authenticated;
grant execute on function public.advance_match_tiebreak(uuid) to service_role;
grant execute on function public.get_match_tiebreak_state(uuid,uuid) to service_role;
grant execute on function public.submit_match_tiebreak_answer(uuid,uuid,uuid,smallint) to service_role;
commit;
