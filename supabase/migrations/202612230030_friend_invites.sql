-- RuneClash private friend invitations with one-time codes.
begin;
create table if not exists public.friend_match_invites(
 id uuid primary key default gen_random_uuid(),
 invite_code text not null unique check(invite_code ~ '^[A-F0-9]{10}$'),
 host_player_id uuid not null references public.players(id) on delete cascade,
 guest_player_id uuid references public.players(id) on delete set null,
 match_id uuid references public.matches(id) on delete set null,
 status text not null default 'pending' check(status in('pending','accepted','expired','cancelled')),
 created_at timestamptz not null default clock_timestamp(),
 expires_at timestamptz not null,
 accepted_at timestamptz,
 check(expires_at>created_at)
);
create index if not exists friend_invites_host_idx on public.friend_match_invites(host_player_id,status,created_at desc);
alter table public.friend_match_invites enable row level security;
revoke all on public.friend_match_invites from anon,authenticated;

create or replace function public.create_friend_invite(p_player_id uuid)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare v_code text; v_invite public.friend_match_invites%rowtype; v_now timestamptz:=clock_timestamp();
begin
 perform pg_advisory_xact_lock(hashtext('runeclash:friend-host:'||p_player_id::text));
 if not exists(select 1 from public.players where id=p_player_id) then raise exception 'player_profile_missing'; end if;
 if exists(select 1 from public.matches where status in('queued','active') and (player_a=p_player_id or player_b=p_player_id)) then raise exception 'player_already_in_match'; end if;
 update public.friend_match_invites set status='expired' where host_player_id=p_player_id and status='pending' and expires_at<=v_now;
 if exists(select 1 from public.friend_match_invites where host_player_id=p_player_id and status='pending' and expires_at>v_now) then
  select * into v_invite from public.friend_match_invites where host_player_id=p_player_id and status='pending' and expires_at>v_now order by created_at desc limit 1;
  return jsonb_build_object('status','pending','inviteId',v_invite.id,'inviteCode',v_invite.invite_code,'expiresAt',v_invite.expires_at);
 end if;
 loop
  v_code:=upper(substr(replace(gen_random_uuid()::text,'-',''),1,10));
  exit when not exists(select 1 from public.friend_match_invites where invite_code=v_code);
 end loop;
 insert into public.friend_match_invites(invite_code,host_player_id,expires_at)
 values(v_code,p_player_id,v_now+interval '15 minutes') returning * into v_invite;
 return jsonb_build_object('status','pending','inviteId',v_invite.id,'inviteCode',v_invite.invite_code,'expiresAt',v_invite.expires_at);
end $$;

create or replace function public.accept_friend_invite(p_player_id uuid,p_code text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare i public.friend_match_invites%rowtype; v_match uuid; v_now timestamptz:=clock_timestamp();
begin
 if p_code is null or p_code !~ '^[A-F0-9]{10}$' then raise exception 'invalid_invite_code'; end if;
 perform pg_advisory_xact_lock(hashtext('runeclash:friend-invite:'||p_code));
 select * into i from public.friend_match_invites where invite_code=p_code for update;
 if not found then raise exception 'invite_not_found'; end if;
 if i.status<>'pending' then raise exception 'invite_not_pending'; end if;
 if v_now>=i.expires_at then update public.friend_match_invites set status='expired' where id=i.id; raise exception 'invite_expired'; end if;
 if i.host_player_id=p_player_id then raise exception 'cannot_accept_own_invite'; end if;
 -- Serialize against other invite acceptances and matchmaking joins for both participants.
 perform 1 from public.players where id in(i.host_player_id,p_player_id) order by id for update;
 if exists(select 1 from public.matches where status in('queued','active') and (player_a=p_player_id or player_b=p_player_id)) then raise exception 'player_already_in_match'; end if;
 if exists(select 1 from public.matches where status in('queued','active') and (player_a=i.host_player_id or player_b=i.host_player_id)) then raise exception 'host_already_in_match'; end if;
 if not exists(select 1 from public.players where id=p_player_id) then raise exception 'player_profile_missing'; end if;
 v_match:=gen_random_uuid();
 insert into public.matches(id,arena_scope,country_code,status,player_a,player_b,bot_opponent,task_ids,scores)
 values(v_match,'global',null,'queued',i.host_player_id,p_player_id,false,'{}',
  jsonb_build_object(i.host_player_id::text,0,p_player_id::text,0));
 insert into public.match_rounds(match_id,round_index,round_type,status)
 values(v_match,0,'slagalica','pending'),(v_match,1,'memorystrike','pending'),
  (v_match,2,'kombinacije','pending'),(v_match,3,'spojnice','pending'),
  (v_match,4,'pitanja','pending'),(v_match,5,'asocijacije','pending');
 update public.friend_match_invites set status='accepted',guest_player_id=p_player_id,match_id=v_match,accepted_at=v_now where id=i.id;
 return jsonb_build_object('status','accepted','matchId',v_match,'hostPlayerId',i.host_player_id,'guestPlayerId',p_player_id);
end $$;

create or replace function public.friend_invite_state(p_player_id uuid,p_code text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare i public.friend_match_invites%rowtype; v_now timestamptz:=clock_timestamp();
begin
 select * into i from public.friend_match_invites where invite_code=p_code and (host_player_id=p_player_id or guest_player_id=p_player_id) for update;
 if not found then raise exception 'invite_not_found'; end if;
 if i.status='pending' and v_now>=i.expires_at then
  update public.friend_match_invites set status='expired' where id=i.id returning * into i;
 end if;
 return jsonb_build_object('status',i.status,'matchId',i.match_id,'inviteCode',i.invite_code,'expiresAt',i.expires_at);
end $$;

create or replace function public.cancel_friend_invite(p_player_id uuid,p_code text)
returns jsonb language plpgsql security definer set search_path=public,pg_temp as $$
declare i public.friend_match_invites%rowtype;
begin
 select * into i from public.friend_match_invites where invite_code=p_code and host_player_id=p_player_id for update;
 if not found then raise exception 'invite_not_found'; end if;
 if i.status<>'pending' then raise exception 'invite_not_pending'; end if;
 update public.friend_match_invites set status='cancelled' where id=i.id;
 return jsonb_build_object('status','cancelled');
end $$;

revoke all on function public.create_friend_invite(uuid) from public,anon,authenticated;
revoke all on function public.accept_friend_invite(uuid,text) from public,anon,authenticated;
revoke all on function public.friend_invite_state(uuid,text) from public,anon,authenticated;
revoke all on function public.cancel_friend_invite(uuid,text) from public,anon,authenticated;
grant execute on function public.create_friend_invite(uuid) to service_role;
grant execute on function public.accept_friend_invite(uuid,text) to service_role;
grant execute on function public.friend_invite_state(uuid,text) to service_role;
grant execute on function public.cancel_friend_invite(uuid,text) to service_role;
commit;
