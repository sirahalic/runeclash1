-- Match orchestration gate: never start a partial six-discipline match.
begin;
create table if not exists public.round_engine_registry(
 round_type text primary key check(round_type in('slagalica','memorystrike','kombinacije','spojnice','pitanja','asocijacije')),
 ready boolean not null default false,
 version text,
 verified_at timestamptz,
 updated_at timestamptz not null default clock_timestamp()
);
alter table public.round_engine_registry enable row level security;
revoke all on public.round_engine_registry from anon,authenticated;
insert into public.round_engine_registry(round_type,ready) values
 ('slagalica',false),('memorystrike',false),('kombinacije',false),('spojnice',false),('pitanja',false),('asocijacije',false)
on conflict(round_type) do nothing;

create or replace function public.set_round_engine_readiness(p_round_type text,p_ready boolean,p_version text default null)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
begin
 if p_round_type not in('slagalica','memorystrike','kombinacije','spojnice','pitanja','asocijacije') then raise exception 'invalid_round_type'; end if;
 if p_ready and (p_version is null or length(trim(p_version))=0) then raise exception 'engine_version_required'; end if;
 if p_round_type='slagalica' and p_ready and (select count(*) from public.slagalica_lexicon where approved and is_base_form and not is_proper and not is_abbreviation and token_count between 7 and 12 and token_count=cardinality(public.slagalica_tokens(word)))<500 then raise exception 'slagalica_lexicon_not_ready'; end if;
 insert into public.round_engine_registry(round_type,ready,version,verified_at,updated_at)
 values(p_round_type,p_ready,p_version,case when p_ready then clock_timestamp() else null end,clock_timestamp())
 on conflict(round_type) do update set ready=excluded.ready,version=excluded.version,verified_at=excluded.verified_at,updated_at=excluded.updated_at;
 return jsonb_build_object('roundType',p_round_type,'ready',p_ready);
end $$;

create or replace function public.activate_match_if_ready(p_match_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; first_round public.match_rounds%rowtype; n integer; now_at timestamptz:=clock_timestamp(); started jsonb;
begin
 select * into m from public.matches where id=p_match_id for update;
 if not found or m.status not in('queued','active') then raise exception 'match_not_available'; end if;
 if m.status='active' then
  select * into first_round from public.match_rounds where match_id=p_match_id and status='active' order by round_index limit 1;
  return jsonb_build_object('status','active','matchId',p_match_id,'currentRoundId',first_round.id,'currentRoundType',first_round.round_type,'deadlineAt',first_round.deadline_at);
 end if;
 select count(*) into n from public.match_rounds where match_id=p_match_id;
 if n<>6 or exists(select 1 from public.match_rounds where match_id=p_match_id and (
   (round_index=0 and round_type<>'slagalica') or
   (round_index=1 and round_type<>'memorystrike') or
   (round_index=2 and round_type<>'kombinacije') or
   (round_index=3 and round_type<>'spojnice') or
   (round_index=4 and round_type<>'pitanja') or
   (round_index=5 and round_type<>'asocijacije'))) then
  raise exception 'invalid_match_round_sequence';
 end if;
 if (select count(*) from public.round_engine_registry)<>6
    or exists(select 1 from public.round_engine_registry where ready=false) then
  return jsonb_build_object('status','waiting_for_engines','matchId',p_match_id);
 end if;
 if m.player_a is null or m.player_b is null then raise exception 'two_players_required'; end if;
 select * into first_round from public.match_rounds where match_id=p_match_id and round_index=0 for update;
 if not found or first_round.status<>'pending' or first_round.round_type<>'slagalica' then raise exception 'first_round_unavailable'; end if;
 update public.matches set status='active',started_at=now_at where id=p_match_id;
 update public.match_rounds set status='active',started_at=now_at,deadline_at=now_at+interval '45 seconds' where id=first_round.id;
 started:=public.slagalica_start_round(p_match_id,first_round.id);
 select * into first_round from public.match_rounds where id=first_round.id;
 return jsonb_build_object('status','active','matchId',p_match_id,'currentRoundId',first_round.id,'currentRoundType','slagalica','deadlineAt',first_round.deadline_at,'roundStarted',started);
end $$;
create or replace function public.activate_queued_matches_after_engine_change()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare queued_match record;
begin
 if new.ready then
  for queued_match in select id from public.matches where status='queued' order by created_at loop
   perform public.activate_match_if_ready(queued_match.id);
  end loop;
 end if;
 return new;
end $$;
drop trigger if exists round_engine_readiness_auto_activate on public.round_engine_registry;
create trigger round_engine_readiness_auto_activate
after insert or update of ready on public.round_engine_registry
for each row execute function public.activate_queued_matches_after_engine_change();

revoke all on function public.set_round_engine_readiness(text,boolean,text) from public,anon,authenticated;
revoke all on function public.activate_match_if_ready(uuid) from public,anon,authenticated;
revoke all on function public.activate_queued_matches_after_engine_change() from public,anon,authenticated;
grant execute on function public.set_round_engine_readiness(text,boolean,text) to service_role;
grant execute on function public.activate_match_if_ready(uuid) to service_role;
comment on table public.round_engine_registry is 'A full match can activate only when all six server round engines have passed deployment verification.';
commit;
