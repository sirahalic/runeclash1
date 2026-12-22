create extension if not exists pgcrypto;
create table if not exists public.players(id uuid primary key references auth.users(id) on delete cascade,nickname text not null,country_code char(2),locale text not null default 'sr',rating int not null default 1000,created_at timestamptz not null default now());
create table if not exists public.leagues(id uuid primary key default gen_random_uuid(),code text unique not null,name text not null,country_code char(2),min_rating int not null default 0,max_rating int);
create table if not exists public.tasks(id text primary key,round_type text not null check(round_type in('runebreak','numberforge','flashtrivia','mindvault')),arena_scope text not null check(arena_scope in('local','global')),country_code char(2),payload jsonb not null,active boolean not null default true);
create table if not exists public.task_translations(task_id text references public.tasks(id) on delete cascade,locale text not null,prompt text not null,options jsonb not null default '[]',answer_index smallint,extra jsonb not null default '{}',primary key(task_id,locale),check(answer_index is null or answer_index between 0 and 3));
create table if not exists public.matches(id uuid primary key default gen_random_uuid(),arena_scope text not null check(arena_scope in('local','global')),country_code char(2),status text not null default 'queued' check(status in('queued','active','finished','cancelled')),player_a uuid references public.players(id),player_b uuid references public.players(id),bot_opponent boolean not null default false,task_ids text[] not null default '{}',scores jsonb not null default '{}',started_at timestamptz,finished_at timestamptz,created_at timestamptz not null default now());
create table if not exists public.match_events(id bigint generated always as identity primary key,match_id uuid not null references public.matches(id) on delete cascade,seq bigint not null,player_id uuid references public.players(id),event_type text not null check(event_type in('answer','curse','round_complete','heartbeat')),task_id text,answer_index smallint,amount int,payload jsonb not null default '{}',created_at timestamptz not null default now(),unique(match_id,seq));
create index if not exists match_queue_idx on public.matches(status,arena_scope,country_code,created_at);
alter table public.players enable row level security;alter table public.matches enable row level security;alter table public.match_events enable row level security;alter table public.tasks enable row level security;alter table public.task_translations enable row level security;
create policy players_read on public.players for select to authenticated using(true);
create policy players_insert_own on public.players for insert to authenticated with check(id=auth.uid());
create policy players_update_own on public.players for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
create policy active_tasks_read on public.tasks for select to authenticated using(active);
create policy task_translations_read on public.task_translations for select to authenticated using(exists(select 1 from public.tasks t where t.id=task_id and t.active));
create policy match_participants_read on public.matches for select to authenticated using(player_a=auth.uid() or player_b=auth.uid());
create policy event_participants_read on public.match_events for select to authenticated using(exists(select 1 from public.matches m where m.id=match_id and (m.player_a=auth.uid() or m.player_b=auth.uid())));
alter publication supabase_realtime add table public.matches;alter publication supabase_realtime add table public.match_events;
-- Production: only Edge Functions with service role may create matches, score answers or apply curses.
-- Matchmaking: enqueue request; wait 3 seconds; pair compatible country/rating queue or create bot match.
-- Global mode sends task IDs only. Each client loads task_translations by (task_id, locale).
-- Submit answer_index 0..3; server validates against canonical answer_index.
