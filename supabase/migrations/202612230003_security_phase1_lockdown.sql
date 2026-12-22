-- RuneClash security phase 1: close direct client access to sensitive data.
-- Apply only after reviewing the app's current data-access paths.
-- Task delivery and answer validation must move behind authenticated Edge Functions.

begin;

drop policy if exists players_read on public.players;
drop policy if exists players_read_self on public.players;
create policy players_read_self
  on public.players
  for select
  to authenticated
  using (id = auth.uid());

-- Do not expose task payloads or translations (including answer_index) to clients.
drop policy if exists active_tasks_read on public.tasks;
drop policy if exists task_translations_read on public.task_translations;

-- No client-facing SELECT policy is intentionally created for tasks or task_translations.
-- Edge Functions using the service role must select only the fields needed for the
-- current task and must never return canonical answers before the round permits it.

comment on table public.tasks is
  'Private task bank. Client reads must go through authenticated server-side task delivery.';
comment on table public.task_translations is
  'Private task content and answer key. Never expose answer_index directly to clients.';

commit;
