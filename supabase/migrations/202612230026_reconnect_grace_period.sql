-- RuneClash reconnect grace window. Server owns presence and forfeit decisions.
begin;
alter table public.matches add column if not exists winner_id uuid references public.players(id);
alter table public.matches add column if not exists finish_reason text;

create table if not exists public.match_presence(
 match_id uuid not null references public.matches(id) on delete cascade,
 player_id uuid not null references public.players(id) on delete cascade,
 last_seen_at timestamptz not null default clock_timestamp(),
 disconnected_at timestamptz,
 reconnect_deadline_at timestamptz,
 primary key(match_id,player_id),
 check((disconnected_at is null and reconnect_deadline_at is null) or
       (disconnected_at is not null and reconnect_deadline_at is not null))
);
alter table public.match_presence enable row level security;
revoke all on public.match_presence from anon,authenticated;

create or replace function public.ensure_match_presence(p_match_id uuid,p_player_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; v_now timestamptz:=clock_timestamp();
begin
 select * into m from public.matches where id=p_match_id for update;
 if not found or p_player_id not in(m.player_a,m.player_b) then raise exception 'match_not_found'; end if;
 if m.status<>'active' then return jsonb_build_object('status',m.status); end if;
 insert into public.match_presence(match_id,player_id,last_seen_at)
 values(p_match_id,m.player_a,v_now),(p_match_id,m.player_b,v_now)
 on conflict(match_id,player_id) do nothing;
 update public.match_presence set last_seen_at=v_now,disconnected_at=null,reconnect_deadline_at=null
 where match_id=p_match_id and player_id=p_player_id;
 return jsonb_build_object('status','active','reconnectGraceSeconds',30);
end $$;

create or replace function public.match_heartbeat(p_match_id uuid,p_player_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; v_now timestamptz:=clock_timestamp();
begin
 select * into m from public.matches where id=p_match_id for update;
 if not found or p_player_id not in(m.player_a,m.player_b) then raise exception 'match_not_found'; end if;
 if m.status<>'active' then return jsonb_build_object('status',m.status); end if;
 insert into public.match_presence(match_id,player_id,last_seen_at)
 values(p_match_id,m.player_a,v_now),(p_match_id,m.player_b,v_now)
 on conflict(match_id,player_id) do nothing;
 update public.match_presence set last_seen_at=v_now,disconnected_at=null,reconnect_deadline_at=null
 where match_id=p_match_id and player_id=p_player_id;
 return jsonb_build_object('status','active','heartbeatAt',v_now);
end $$;

create or replace function public.check_match_presence(p_match_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare m public.matches%rowtype; p public.match_presence%rowtype; v_now timestamptz:=clock_timestamp();
 v_winner uuid; v_deadline timestamptz; v_disconnected uuid;
begin
 select * into m from public.matches where id=p_match_id for update;
 if not found then raise exception 'match_not_found'; end if;
 if m.status<>'active' then return jsonb_build_object('status',m.status,'winnerId',m.winner_id,'finishReason',m.finish_reason); end if;
 for p in select * from public.match_presence where match_id=p_match_id for update loop
  if p.disconnected_at is null and p.last_seen_at < v_now-interval '6 seconds' then
   update public.match_presence set disconnected_at=v_now,reconnect_deadline_at=v_now+interval '30 seconds'
    where match_id=p_match_id and player_id=p.player_id;
  end if;
 end loop;
 select player_id,reconnect_deadline_at into v_disconnected,v_deadline
 from public.match_presence where match_id=p_match_id and disconnected_at is not null
 order by disconnected_at limit 1;
 if v_disconnected is null then return jsonb_build_object('status','active'); end if;
 if v_now>=v_deadline then
  v_winner:=case when v_disconnected=m.player_a then m.player_b else m.player_a end;
  update public.matches set status='finished',finished_at=v_now,winner_id=v_winner,finish_reason='disconnect_timeout'
   where id=p_match_id;
  return jsonb_build_object('status','finished','winnerId',v_winner,'finishReason','disconnect_timeout');
 end if;
 return jsonb_build_object('status','reconnect_grace','disconnectedPlayerId',v_disconnected,'reconnectDeadlineAt',v_deadline,
  'remainingMs',greatest(0,extract(epoch from (v_deadline-v_now))*1000)::bigint);
end $$;

revoke all on function public.ensure_match_presence(uuid,uuid) from public,anon,authenticated;
revoke all on function public.match_heartbeat(uuid,uuid) from public,anon,authenticated;
revoke all on function public.check_match_presence(uuid) from public,anon,authenticated;
grant execute on function public.ensure_match_presence(uuid,uuid) to service_role;
grant execute on function public.match_heartbeat(uuid,uuid) to service_role;
grant execute on function public.check_match_presence(uuid) to service_role;
commit;
