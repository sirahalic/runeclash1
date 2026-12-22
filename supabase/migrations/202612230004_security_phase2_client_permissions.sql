-- RuneClash security phase 2: make the client read-only for match state
-- and disable Postgres Changes until private Realtime channel authorization exists.
-- Server-side Edge Functions will use the service role after validating the caller.

begin;

-- Remove any broad table grants inherited from Supabase defaults.
revoke all on table public.tasks, public.task_translations
  from anon, authenticated;
revoke all on table public.matches, public.match_events
  from anon, authenticated;
revoke all on table public.players
  from anon, authenticated;

-- Re-grant only the minimum operations needed by the current RLS policies.
grant select, insert, update on table public.players to authenticated;
grant select on table public.matches, public.match_events to authenticated;

-- No client SELECT/INSERT/UPDATE/DELETE on the task bank or answer keys.
-- No client INSERT/UPDATE/DELETE on match state or match events.
-- Edge Functions must perform all authoritative game mutations.

-- Until private channel authorization is implemented and tested, do not broadcast
-- match rows or event rows through the shared Postgres Changes publication.
alter publication supabase_realtime drop table if exists public.matches;
alter publication supabase_realtime drop table if exists public.match_events;

commit;
