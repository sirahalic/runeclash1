-- RuneClash: atomic, idempotent import for explicitly approved quiz questions.
begin;
create or replace function public.import_approved_quiz_batch(p_batch jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_item jsonb; v_tr jsonb; v_sr jsonb; v_options jsonb; v_payload jsonb;
  v_id text; v_hash text; v_existing_hash text; v_existing_id text;
  v_locale text; v_prompt text; v_correct text; v_answer_index integer;
  v_distinct_options integer; v_extra jsonb;
  v_inserted_tasks integer := 0; v_existing_tasks integer := 0;
  v_skipped_content_duplicates integer := 0; v_inserted_translations integer := 0;
  v_existing_translations integer := 0; v_translation public.task_translations%rowtype;
begin
  if p_batch is null or jsonb_typeof(p_batch) <> 'array'
     or jsonb_array_length(p_batch) = 0 or jsonb_array_length(p_batch) > 500 then
    raise exception 'invalid_batch_size' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('runeclash-approved-question-import', 0));

  for v_item in select value from jsonb_array_elements(p_batch) as e(value) loop
    if jsonb_typeof(v_item) <> 'object'
       or coalesce(v_item->>'round_type','') <> 'pitanja'
       or coalesce(v_item->>'active','true') <> 'false'
       or coalesce(v_item->>'arena_scope','global') <> 'global'
       or coalesce(v_item->>'id','') = ''
       or coalesce(v_item->>'source_name','') = ''
       or coalesce(v_item->>'source_url','') !~ '^https://'
       or coalesce(v_item->>'verified_at','') = ''
       or coalesce(v_item->>'content_hash','') !~ '^[0-9a-f]{64}$' then
      raise exception 'invalid_or_unapproved_question: %', coalesce(v_item->>'id','unknown') using errcode = '22023';
    end if;

    v_id := v_item->>'id'; v_hash := v_item->>'content_hash'; v_payload := v_item->'payload';
    if jsonb_typeof(v_payload) <> 'object' or coalesce(v_payload->>'correct_answer','') = '' then
      raise exception 'missing_correct_answer: %', v_id using errcode = '22023';
    end if;
    if not (v_payload ? 'type') then v_payload := jsonb_set(v_payload, '{type}', '"multiple_choice"'::jsonb, true); end if;
    if v_payload->>'type' <> 'multiple_choice' then
      raise exception 'invalid_question_payload_type: %', v_id using errcode = '22023';
    end if;
    if coalesce(jsonb_typeof(v_item->'translations') <> 'array', true)
       or jsonb_array_length(v_item->'translations') = 0 then
      raise exception 'missing_translations: %', v_id using errcode = '22023';
    end if;
    select value into v_sr from jsonb_array_elements(v_item->'translations') as tr(value)
      where value->>'locale' = 'sr' limit 1;
    if v_sr is null then raise exception 'missing_serbian_translation: %', v_id using errcode = '22023'; end if;

    v_prompt := v_sr->>'prompt'; v_options := v_sr->'options';
    v_correct := v_payload->>'correct_answer'; v_answer_index := nullif(v_sr->>'answer_index','')::integer;
    if coalesce(v_prompt,'') = '' or jsonb_typeof(v_options) <> 'array'
       or jsonb_array_length(v_options) <> 4 or v_answer_index is null
       or v_answer_index < 0 or v_answer_index > 3
       or (v_options->>v_answer_index) is distinct from v_correct then
      raise exception 'invalid_question_options_or_answer: %', v_id using errcode = '22023';
    end if;
    select count(distinct value) into v_distinct_options
      from jsonb_array_elements_text(v_options) as opt(value);
    if v_distinct_options <> 4 then raise exception 'duplicate_question_options: %', v_id using errcode = '22023'; end if;

    select content_hash into v_existing_hash from public.tasks where id = v_id;
    if found then
      if v_existing_hash is distinct from v_hash then
        raise exception 'id_conflict_with_different_content: %', v_id using errcode = '23505';
      end if;
      v_existing_tasks := v_existing_tasks + 1;
    else
      select id into v_existing_id from public.tasks where content_hash = v_hash;
      if found then v_skipped_content_duplicates := v_skipped_content_duplicates + 1; continue; end if;
      insert into public.tasks (
        id,round_type,arena_scope,country_code,payload,active,category,difficulty,
        source_name,source_url,verified_at,content_hash
      ) values (
        v_id,'pitanja','global',null,v_payload,false,
        coalesce(nullif(v_item->>'category',''),'opste'),
        (v_item->>'difficulty')::smallint,
        v_item->>'source_name',v_item->>'source_url',
        (v_item->>'verified_at')::timestamptz,v_hash
      );
      v_inserted_tasks := v_inserted_tasks + 1;
    end if;

    for v_tr in select value from jsonb_array_elements(v_item->'translations') as tr(value) loop
      v_locale := v_tr->>'locale'; v_prompt := v_tr->>'prompt';
      v_options := coalesce(v_tr->'options','[]'::jsonb);
      v_answer_index := nullif(v_tr->>'answer_index','')::integer;
      v_extra := coalesce(v_tr->'extra','{}'::jsonb);
      select * into v_translation from public.task_translations
        where task_id = v_id and locale = v_locale;
      if found then
        if v_translation.prompt is distinct from v_prompt
           or v_translation.options is distinct from v_options
           or v_translation.answer_index is distinct from v_answer_index
           or v_translation.extra is distinct from v_extra then
          raise exception 'translation_conflict: % / %',v_id,v_locale using errcode = '23505';
        end if;
        v_existing_translations := v_existing_translations + 1;
      else
        insert into public.task_translations(task_id,locale,prompt,options,answer_index,extra)
          values(v_id,v_locale,v_prompt,v_options,v_answer_index,v_extra);
        v_inserted_translations := v_inserted_translations + 1;
      end if;
    end loop;
  end loop;

  return jsonb_build_object(
    'received',jsonb_array_length(p_batch),'inserted_tasks',v_inserted_tasks,
    'already_present_same_id_and_hash',v_existing_tasks,
    'skipped_duplicate_content',v_skipped_content_duplicates,
    'inserted_translations',v_inserted_translations,
    'already_present_translations',v_existing_translations,'active',false
  );
end;
$$;
revoke all on function public.import_approved_quiz_batch(jsonb) from public, anon, authenticated;
grant execute on function public.import_approved_quiz_batch(jsonb) to service_role;
commit;
