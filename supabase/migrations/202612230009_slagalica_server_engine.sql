-- RuneClash server-authoritative Slagalica.
begin;
create table if not exists public.slagalica_lexicon (
  word text primary key,
  token_count smallint not null check (token_count between 1 and 12),
  source_name text not null,
  source_license text not null,
  source_url text,
  approved boolean not null default false,
  is_base_form boolean not null default false,
  is_proper boolean not null default false,
  is_abbreviation boolean not null default false,
  reviewed_at timestamptz,
  check (word = upper(word)),
  check (word !~ '[^A-ZČĆŠĐŽ]')
);
alter table public.slagalica_lexicon enable row level security;
revoke all on public.slagalica_lexicon from anon, authenticated;

create or replace function public.slagalica_tokens(p_word text)
returns text[] language sql immutable strict set search_path=public,pg_temp as $$
 select coalesce(array_agg(captures[1] order by ord),'{}'::text[])
 from regexp_matches(upper(p_word),'DŽ|LJ|NJ|[A-ZČĆŠĐŽ]','g') with ordinality as matches(captures,ord)
$$;

create or replace function public.slagalica_start_round(p_match_id uuid,p_round_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 m public.matches%rowtype; r public.match_rounds%rowtype; source text;
 tiles text[]; tokens text[];
 pool text[]:=array['A','A','A','E','E','E','I','I','O','O','N','N','R','R','S','T','K','L','M','D','U','V','P','J','Č','Ć','Š','Ž','Đ','LJ','NJ','DŽ'];
 now_at timestamptz:=clock_timestamp();
begin
 select * into m from public.matches where id=p_match_id for update;
 if not found or m.status<>'active' then raise exception 'match_not_active'; end if;
 if m.player_a is null or m.player_b is null then raise exception 'two_players_required'; end if;
 select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id for update;
 if not found or r.round_type<>'slagalica' or r.status<>'active' then raise exception 'round_not_active'; end if;
 if r.server_state<>'{}'::jsonb then raise exception 'round_already_started'; end if;
 select word into source from public.slagalica_lexicon where approved and is_base_form and not is_proper and not is_abbreviation and token_count between 7 and 12 and token_count=cardinality(public.slagalica_tokens(word)) order by random() limit 1;
 if source is null then raise exception 'slagalica_dictionary_unavailable'; end if;
 tokens:=public.slagalica_tokens(source);
 if cardinality(tokens)<7 or cardinality(tokens)>12 then raise exception 'invalid_source_word'; end if;
 tiles:=tokens;
 while cardinality(tiles)<12 loop
   tiles:=array_append(tiles,pool[1+floor(random()*cardinality(pool))::integer]);
 end loop;
 select array_agg(t order by random()) into tiles from unnest(tiles) t;
 update public.match_rounds set started_at=now_at,deadline_at=now_at+interval '45 seconds',
   server_state=jsonb_build_object('tiles',to_jsonb(tiles),'sourceWord',source) where id=p_round_id;
 return jsonb_build_object('started',true,'deadlineAt',now_at+interval '45 seconds','tileCount',12);
end $$;

create unique index if not exists match_moves_one_slagalica_answer
 on public.match_moves(round_id,player_id) where move_type='slagalica_answer';

create or replace function public.slagalica_submit_answer(
 p_match_id uuid,p_round_id uuid,p_player_id uuid,p_idempotency_key uuid,p_tile_indices integer[]
) returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 m public.matches%rowtype; r public.match_rounds%rowtype; old_move public.match_moves%rowtype;
 tiles text[]; answer text; score_value integer; now_at timestamptz:=clock_timestamp(); move_id bigint;
begin
 if p_idempotency_key is null or p_tile_indices is null or cardinality(p_tile_indices)<1 or cardinality(p_tile_indices)>12 then raise exception 'invalid_move'; end if;
 if cardinality(p_tile_indices)<>(select count(distinct x) from unnest(p_tile_indices) x)
   or exists(select 1 from unnest(p_tile_indices) x where x<0 or x>11) then raise exception 'invalid_tile_indices'; end if;
 select * into m from public.matches where id=p_match_id for update;
 if not found or m.status<>'active' or p_player_id not in(m.player_a,m.player_b) then raise exception 'match_not_found'; end if;
 select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id for update;
 if not found or r.round_type<>'slagalica' or r.status<>'active' then raise exception 'round_not_active'; end if;
 select * into old_move from public.match_moves where round_id=p_round_id and player_id=p_player_id and move_type='slagalica_answer';
 if found then return jsonb_build_object('duplicate',true,'word',old_move.evaluation->>'word','awardedPoints',old_move.awarded_points,'score',coalesce((old_move.evaluation->>'scoreAfter')::integer,0)); end if;
 if now_at>=r.deadline_at then raise exception 'slagalica_deadline_passed'; end if;
 select array(select jsonb_array_elements_text(r.server_state->'tiles')) into tiles;
 if cardinality(tiles)<>12 then raise exception 'slagalica_board_unavailable'; end if;
 select string_agg(tiles[x+1],'' order by ord) into answer from unnest(p_tile_indices) with ordinality as picked(x,ord);
 if cardinality(public.slagalica_tokens(answer))<>cardinality(p_tile_indices) then raise exception 'invalid_tile_sequence'; end if;
 if exists(select 1 from public.slagalica_lexicon where word=answer and approved and is_base_form and not is_proper and not is_abbreviation and token_count=cardinality(public.slagalica_tokens(word))) then score_value:=least(60,cardinality(p_tile_indices)*5); else score_value:=0; end if;
 insert into public.match_moves(round_id,player_id,idempotency_key,move_type,submitted_move,evaluation,awarded_points,accepted,received_at)
 values(p_round_id,p_player_id,p_idempotency_key,'slagalica_answer',jsonb_build_object('tileIndices',p_tile_indices),
 jsonb_build_object('word',answer,'valid',score_value>0,'scoreAfter',score_value),score_value,true,now_at) returning id into move_id;
 insert into public.match_round_player_scores(round_id,player_id,score) values(p_round_id,p_player_id,score_value)
 on conflict(round_id,player_id) do update set score=excluded.score,updated_at=now_at;
 update public.matches set scores=jsonb_set(coalesce(scores,'{}'::jsonb),array[p_player_id::text],
 to_jsonb(coalesce((scores->>p_player_id::text)::integer,0)+score_value),true) where id=p_match_id;
 return jsonb_build_object('moveId',move_id,'duplicate',false,'word',answer,'valid',score_value>0,'awardedPoints',score_value,'score',score_value);
end $$;

create or replace function public.slagalica_get_state(p_match_id uuid,p_round_id uuid,p_player_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare
 m public.matches%rowtype; r public.match_rounds%rowtype; mine public.match_moves%rowtype;
 opponent uuid; finished_now boolean:=false; best jsonb:='[]'::jsonb; my_score integer:=0; other_score integer:=0;
begin
 select * into m from public.matches where id=p_match_id and (player_a=p_player_id or player_b=p_player_id);
 if not found then raise exception 'match_not_found'; end if;
 select * into r from public.match_rounds where id=p_round_id and match_id=p_match_id;
 if not found or r.round_type<>'slagalica' then raise exception 'round_not_found'; end if;
 if r.status='active' and (clock_timestamp()>=r.deadline_at or
   (select count(*) from public.match_moves where round_id=p_round_id and move_type='slagalica_answer')=2) then
   update public.match_rounds set status='finished',finished_at=clock_timestamp() where id=p_round_id;
   r.status:='finished';
 end if;
 select * into mine from public.match_moves where round_id=p_round_id and player_id=p_player_id and move_type='slagalica_answer';
 opponent:=case when m.player_a=p_player_id then m.player_b else m.player_a end;
 select coalesce((select score from public.match_round_player_scores where round_id=p_round_id and player_id=p_player_id),0),
        coalesce((select score from public.match_round_player_scores where round_id=p_round_id and player_id=opponent),0)
 into my_score,other_score;
 if r.status='finished' then
   select coalesce(jsonb_agg(jsonb_build_object('word',word,'letters',token_count) order by token_count desc,word),'[]'::jsonb)
   into best from (select word,cardinality(public.slagalica_tokens(word)) as token_count from public.slagalica_lexicon where approved and is_base_form and not is_proper and not is_abbreviation
   and cardinality(public.slagalica_tokens(word))=public.slagalica_lexicon.token_count
   and not exists(select 1 from (select tok,count(*) n from unnest(public.slagalica_tokens(word)) tok group by tok) need
   where need.n>(select count(*) from jsonb_array_elements_text(r.server_state->'tiles') t where t.value=need.tok))
   order by token_count desc,word limit 3) q;
 end if;
 return jsonb_build_object('roundStatus',r.status,'deadlineAt',r.deadline_at,
 'tiles',case when r.status in('active','finished') then r.server_state->'tiles' else null end,
 'hasAnswered',mine.id is not null,
 'answer',case when mine.id is not null then jsonb_build_object('word',mine.evaluation->>'word','valid',(mine.evaluation->>'valid')::boolean,'points',mine.awarded_points) else null end,
 'opponentAnswer',case when r.status='finished' then (select jsonb_build_object('word',mm.evaluation->>'word','points',mm.awarded_points) from public.match_moves mm where mm.round_id=p_round_id and mm.player_id=opponent and mm.move_type='slagalica_answer') else null end,
 'scores',jsonb_build_object('you',my_score,'opponent',other_score),
 'computerSolutions',case when r.status='finished' then best else null end,
 'sourceWord',case when r.status='finished' then r.server_state->>'sourceWord' else null end);
end $$;

revoke all on function public.slagalica_start_round(uuid,uuid) from public,anon,authenticated;
revoke all on function public.slagalica_submit_answer(uuid,uuid,uuid,uuid,integer[]) from public,anon,authenticated;
revoke all on function public.slagalica_get_state(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.slagalica_start_round(uuid,uuid) to service_role;
grant execute on function public.slagalica_submit_answer(uuid,uuid,uuid,uuid,integer[]) to service_role;
grant execute on function public.slagalica_get_state(uuid,uuid,uuid) to service_role;
comment on table public.slagalica_lexicon is 'Reviewed Serbian base-form lexicon; import only with documented compatible licence and provenance.';
commit;
