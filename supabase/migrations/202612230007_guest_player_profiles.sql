-- RuneClash phase 7: create a minimal player profile for every new auth user.
-- Required before server-side matchmaking can safely reference matches.player_a/player_b.
begin;

create or replace function public.create_runeclash_player_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_nickname text;
  v_locale text;
begin
  v_nickname := coalesce(
    nullif(left(regexp_replace(coalesce(new.raw_user_meta_data->>'nickname', ''), '[^[:alnum:]_ -]', '', 'g'), 20), ''),
    'Igrač-' || upper(substr(replace(new.id::text, '-', ''), 1, 6))
  );
  v_locale := case
    when new.raw_user_meta_data->>'locale' ~ '^[a-z]{2}(-[A-Z]{2})?$'
      then new.raw_user_meta_data->>'locale'
    else 'sr'
  end;

  insert into public.players(id, nickname, locale)
  values (new.id, v_nickname, v_locale)
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function public.create_runeclash_player_for_auth_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created_runeclash on auth.users;
create trigger on_auth_user_created_runeclash
after insert on auth.users
for each row execute function public.create_runeclash_player_for_auth_user();

-- Backfill accounts that existed before this trigger was installed.
insert into public.players(id, nickname, locale)
select
  u.id,
  'Igrač-' || upper(substr(replace(u.id::text, '-', ''), 1, 6)),
  'sr'
from auth.users u
left join public.players p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

commit;
