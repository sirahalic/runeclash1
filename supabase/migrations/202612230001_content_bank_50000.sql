-- RuneClash content bank expansion: target 50,000 tasks across six disciplines.
-- Apply in Supabase SQL Editor. This migration prepares storage and progress tracking;
-- it does not fabricate or automatically insert 50,000 tasks.

alter table public.tasks
  add column if not exists category text not null default 'opste',
  add column if not exists difficulty smallint not null default 1,
  add column if not exists source_name text,
  add column if not exists source_url text,
  add column if not exists verified_at timestamptz,
  add column if not exists content_hash text,
  add column if not exists created_at timestamptz not null default now();

do $$
declare c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.tasks'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%round_type%'
  loop
    execute format('alter table public.tasks drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.tasks
  add constraint tasks_round_type_six_check
  check (round_type in ('slagalica','memorystrike','kombinacije','spojnice','pitanja','asocijacije'));

alter table public.tasks
  add constraint tasks_difficulty_check check (difficulty between 1 and 5);

create unique index if not exists tasks_content_hash_unique
  on public.tasks(content_hash) where content_hash is not null;
create index if not exists tasks_active_round_category_idx
  on public.tasks(active, round_type, category, difficulty);
create index if not exists tasks_scope_round_idx
  on public.tasks(arena_scope, round_type, country_code) where active;

create table if not exists public.content_bank_targets (
  round_type text primary key check (round_type in ('slagalica','memorystrike','kombinacije','spojnice','pitanja','asocijacije')),
  target_count integer not null check (target_count > 0)
);

insert into public.content_bank_targets(round_type,target_count) values
 ('slagalica',10000),
 ('memorystrike',5000),
 ('kombinacije',5000),
 ('spojnice',10000),
 ('pitanja',15000),
 ('asocijacije',5000)
on conflict (round_type) do update set target_count = excluded.target_count;

create or replace view public.content_bank_progress as
select
  t.round_type,
  coalesce(count(k.id),0)::integer as total_tasks,
  coalesce(count(k.id) filter (where k.active),0)::integer as active_tasks,
  t.target_count,
  greatest(t.target_count - coalesce(count(k.id) filter (where k.active),0),0)::integer as remaining
from public.content_bank_targets t
left join public.tasks k on k.round_type = t.round_type
group by t.round_type,t.target_count;

alter table public.content_bank_targets enable row level security;
drop policy if exists content_bank_targets_read on public.content_bank_targets;
create policy content_bank_targets_read on public.content_bank_targets
  for select to authenticated using (true);

comment on table public.tasks is 'RuneClash task bank. One canonical task ID per task; localized text is stored in task_translations.';
comment on column public.tasks.content_hash is 'Normalized content fingerprint used to prevent duplicate task imports.';
comment on column public.tasks.verified_at is 'Timestamp of factual verification; required by the editorial import pipeline for factual quiz tasks.';
comment on view public.content_bank_progress is 'Progress toward the 50,000-task target, split by RuneClash discipline.';
