-- Optimize authenticated identity lookups in row-level security predicates.
begin;

drop policy if exists players_insert_own on public.players;
create policy players_insert_own on public.players
  for insert to authenticated
  with check (id = (select auth.uid()));

drop policy if exists players_update_own on public.players;
create policy players_update_own on public.players
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

drop policy if exists players_read_self on public.players;
create policy players_read_self on public.players
  for select to authenticated
  using (id = (select auth.uid()));

drop policy if exists match_participants_read on public.matches;
create policy match_participants_read on public.matches
  for select to authenticated
  using (player_a = (select auth.uid()) or player_b = (select auth.uid()));

drop policy if exists event_participants_read on public.match_events;
create policy event_participants_read on public.match_events
  for select to authenticated
  using (exists (
    select 1 from public.matches m
    where m.id = match_id
      and (m.player_a = (select auth.uid()) or m.player_b = (select auth.uid()))
  ));

commit;
