-- Players may edit only their public profile fields.
-- Rating and match results remain server-controlled.
begin;

revoke update on table public.players from public, anon, authenticated;
revoke update (id, rating, created_at) on table public.players from public, anon, authenticated;
grant update (nickname, country_code, locale) on table public.players to authenticated;

comment on column public.players.rating is
  'Server-controlled matchmaking rating. Authenticated clients must never update this column.';

commit;
