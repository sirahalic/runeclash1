alter table public.tasks add column if not exists review_status text not null default 'pending_review';
alter table public.tasks drop constraint if exists tasks_review_status_check;
alter table public.tasks add constraint tasks_review_status_check check (review_status in ('pending_review','approved','rejected'));
update public.tasks set active=false where review_status<>'approved';
create index if not exists tasks_review_status_idx on public.tasks(review_status,active,round_type);
comment on column public.tasks.review_status is 'Editorial gate: pending_review content must never be served; only approved content may be active.';

alter table public.tasks drop constraint if exists tasks_active_requires_approval_check;
alter table public.tasks add constraint tasks_active_requires_approval_check check (active = false or review_status = 'approved');
