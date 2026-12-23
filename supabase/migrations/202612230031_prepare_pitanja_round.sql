-- Prepare six shared, reviewed Pitanja tasks for each match before the round starts.
begin;
create or replace function public.prepare_pitanja_round(p_match_id uuid,p_round_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; r public.match_rounds%rowtype; v_count integer; v_candidates integer;
begin
 select * into m from public.matches where id=p_match_id for update;
 if not found or m.status<>'active' then raise exception 'match_not_active'; end if;
 select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id for update;
 if not found or r.round_type<>'pitanja' or r.status<>'pending' then raise exception 'pitanja_round_not_pending'; end if;
 select count(*) into v_count from public.round_questions where round_id=p_round_id;
 if v_count=6 then return jsonb_build_object('status','prepared','duplicate',true,'questionCount',6); end if;
 if v_count<>0 then raise exception 'pitanja_partial_question_set'; end if;
 select count(*) into v_candidates from public.tasks t
 where t.round_type='pitanja' and t.active=true
  and (t.arena_scope='global' or (t.arena_scope=m.arena_scope and t.country_code is not distinct from m.country_code))
  and exists(select 1 from public.task_translations tr where tr.task_id=t.id and tr.locale='sr'
   and tr.answer_index between 0 and 3 and jsonb_typeof(tr.options)='array' and jsonb_array_length(tr.options)=4);
 if v_candidates<6 then return jsonb_build_object('status','waiting_for_content','availableQuestions',v_candidates); end if;
 insert into public.round_questions(round_id,question_index,task_id)
 select p_round_id,(row_number() over(order by random())-1)::smallint,chosen.id
 from (
  select t.id from public.tasks t
  where t.round_type='pitanja' and t.active=true
   and (t.arena_scope='global' or (t.arena_scope=m.arena_scope and t.country_code is not distinct from m.country_code))
   and exists(select 1 from public.task_translations tr where tr.task_id=t.id and tr.locale='sr'
    and tr.answer_index between 0 and 3 and jsonb_typeof(tr.options)='array' and jsonb_array_length(tr.options)=4)
  order by random() limit 6
 ) chosen;
 return jsonb_build_object('status','prepared','questionCount',6);
end $$;
revoke all on function public.prepare_pitanja_round(uuid,uuid) from public,anon,authenticated;
grant execute on function public.prepare_pitanja_round(uuid,uuid) to service_role;
commit;
