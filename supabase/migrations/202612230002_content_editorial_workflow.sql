-- Editorial workflow for RuneClash content.
alter table public.tasks
  add column if not exists source_license text,
  add column if not exists source_ref text,
  add column if not exists editorial_status text not null default 'predlog',
  add column if not exists status_reason text,
  add column if not exists reviewed_by uuid references auth.users(id),
  add column if not exists reviewed_at timestamptz,
  add column if not exists generator_version text,
  add column if not exists generator_params jsonb not null default '{}'::jsonb;
alter table public.tasks drop constraint if exists tasks_editorial_status_check;
alter table public.tasks add constraint tasks_editorial_status_check check (editorial_status in ('predlog','provereno','odobreno','odbijeno'));
update public.tasks set active=false, editorial_status='predlog',
 status_reason=coalesce(status_reason,'Čeka novu proveru izvora i uredničko odobrenje prema CONTENT.md.'),
 reviewed_by=null, reviewed_at=null where active=true;
alter table public.tasks drop constraint if exists tasks_active_requires_approval_check;
alter table public.tasks add constraint tasks_active_requires_approval_check check (active=false or editorial_status='odobreno');
create index if not exists tasks_editorial_queue_idx on public.tasks(editorial_status,round_type,created_at);
create table if not exists public.content_error_reports (
 id uuid primary key default gen_random_uuid(),
 task_id text not null references public.tasks(id) on delete cascade,
 reporter_id uuid references auth.users(id) on delete set null,
 report_text text not null check(char_length(report_text) between 5 and 2000),
 status text not null default 'open' check(status in ('open','reviewing','resolved','rejected')),
 created_at timestamptz not null default now(),
 reviewed_by uuid references auth.users(id), reviewed_at timestamptz, resolution_note text
);
alter table public.content_error_reports enable row level security;
revoke all on public.content_error_reports from anon,authenticated;
revoke all on public.tasks from anon,authenticated;
comment on column public.tasks.editorial_status is 'Only approved tasks may be active. See CONTENT.md.';
comment on column public.tasks.source_license is 'Exact license for source data/lexicon; do not infer license.';
comment on table public.content_error_reports is 'Player-submitted reports; server-managed, not directly exposed to clients.';
