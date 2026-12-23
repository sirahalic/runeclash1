-- Require a substantial validated active task pool before enabling Kombinacije.
begin;
create or replace function public.set_round_engine_readiness(p_round_type text,p_ready boolean,p_version text default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if p_round_type not in('slagalica','memorystrike','kombinacije','spojnice','pitanja','asocijacije') then raise exception 'invalid_round_type'; end if;
 if p_ready and (p_version is null or length(trim(p_version))=0) then raise exception 'engine_version_required'; end if;
 if p_round_type='slagalica' and p_ready and (select count(*) from public.slagalica_lexicon where approved and is_base_form and not is_proper and not is_abbreviation and token_count between 7 and 12 and token_count=cardinality(public.slagalica_tokens(word)))<500 then raise exception 'slagalica_lexicon_not_ready'; end if;
 if p_round_type='kombinacije' and p_ready and (
  select count(*) from public.tasks t
  where t.round_type='kombinacije' and t.active=true
   and jsonb_typeof(t.payload->'symbols')='array'
   and jsonb_array_length(t.payload->'symbols')>=2
   and jsonb_typeof(t.payload->'secret_indices')='array'
   and jsonb_array_length(t.payload->'secret_indices')=4
   and exists(select 1 from public.task_translations tr where tr.task_id=t.id and tr.locale='sr' and length(trim(tr.prompt))>0)
 )<500 then raise exception 'kombinacije_content_not_ready'; end if;
 if p_round_type='spojnice' and p_ready and (
  select count(*) from public.tasks t
  where t.round_type='spojnice' and t.active=true
   and jsonb_typeof(t.payload->'pairs')='array'
   and jsonb_array_length(t.payload->'pairs')=8
   and not exists(select 1 from jsonb_array_elements(t.payload->'pairs') p
     where jsonb_typeof(p->'left')<>'string' or jsonb_typeof(p->'right')<>'string'
      or length(trim(p->>'left'))=0 or length(trim(p->>'right'))=0)
   and (select count(distinct lower(p->>'left')) from jsonb_array_elements(t.payload->'pairs') p)=8
   and (select count(distinct lower(p->>'right')) from jsonb_array_elements(t.payload->'pairs') p)=8
   and exists(select 1 from public.task_translations tr where tr.task_id=t.id and tr.locale='sr' and length(trim(tr.prompt))>0)
 )<500 then raise exception 'spojnice_content_not_ready'; end if;
 if p_round_type='pitanja' and p_ready and (
  select count(*) from public.tasks t
  where t.round_type='pitanja' and t.active=true
   and exists(select 1 from public.task_translations tr where tr.task_id=t.id and tr.locale='sr'
    and tr.answer_index between 0 and 3 and jsonb_typeof(tr.options)='array' and jsonb_array_length(tr.options)=4
    and length(trim(tr.prompt))>0)
 )<500 then raise exception 'pitanja_content_not_ready'; end if;
 if p_round_type='asocijacije' and p_ready and (
  select count(*) from public.tasks t
  where t.round_type='asocijacije' and t.active=true
   and jsonb_typeof(t.payload->'columns')='array'
   and jsonb_array_length(t.payload->'columns')=4
   and length(trim(t.payload->>'final_answer'))>0
   and not exists(select 1 from jsonb_array_elements(t.payload->'columns') c
     where jsonb_typeof(c->'clues')<>'array' or jsonb_array_length(c->'clues')<>4
      or length(trim(c->>'answer'))=0)
   and exists(select 1 from public.task_translations tr where tr.task_id=t.id and tr.locale='sr' and length(trim(tr.prompt))>0)
 )<500 then raise exception 'asocijacije_content_not_ready'; end if;
 insert into public.round_engine_registry(round_type,ready,version,verified_at,updated_at)
 values(p_round_type,p_ready,p_version,case when p_ready then clock_timestamp() else null end,clock_timestamp())
 on conflict(round_type) do update set ready=excluded.ready,version=excluded.version,verified_at=excluded.verified_at,updated_at=excluded.updated_at;
 return jsonb_build_object('roundType',p_round_type,'ready',p_ready);
end $$;


revoke all on function public.set_round_engine_readiness(text,boolean,text) from public,anon,authenticated;
grant execute on function public.set_round_engine_readiness(text,boolean,text) to service_role;
commit;
