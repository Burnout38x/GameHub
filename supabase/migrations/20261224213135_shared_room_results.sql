-- Shared matches count toward play and points, without changing wins or streaks.
-- Replaces the standard room function only. Previously recorded results stay intact.
create or replace function public.finish_room_game(target_room_id uuid)
returns boolean language plpgsql security definer set search_path = public as $$
declare
  r public.rooms%rowtype;
  p record;
  prof public.profiles%rowtype;
  game_type text;
  competitive boolean;
  winners uuid[] := '{}';
  player_count integer;
  won boolean;
  next_streak integer;
begin
  select * into r from public.rooms where id = target_room_id for update;
  if not found or r.status <> 'playing' then return false; end if;
  select count(*) into player_count from public.room_players where room_id = r.id;
  if player_count = 0 then raise exception 'No players in room'; end if;
  select type, player_count > 1 and slug not in ('would-you-rather', 'who-remembers')
    into game_type, competitive from public.games where id = r.game_id;
  if competitive then
    -- A positive tie still credits every leader. A scoreless game has no winner.
    select coalesce(array_agg(profile_id), '{}'::uuid[]) into winners
      from public.room_players where room_id = r.id and score > 0
      and score = (select max(score) from public.room_players where room_id = r.id);
  end if;
  -- Stable lock order prevents deadlocks when the same players finish different rooms together.
  for p in select * from public.room_players where room_id = r.id order by profile_id loop
    select * into prof from public.profiles where id = p.profile_id for update;
    won := p.profile_id = any(winners);
    next_streak := case when won then prof.current_streak + 1 when competitive then 0 else prof.current_streak end;
    insert into public.match_history(room_id, profile_id, game_id, score, won)
      values(r.id, p.profile_id, r.game_id, p.score, won);
    update public.profiles set games_played = games_played + 1,
      games_won = games_won + case when won then 1 else 0 end,
      total_points = total_points + p.score, current_streak = next_streak,
      best_streak = greatest(best_streak, next_streak) where id = p.profile_id;
    insert into public.profile_achievements(profile_id, achievement_id)
      select p.profile_id, a.id from public.achievements a where
        a.slug = 'first-game'
        or (a.slug = 'first-win' and won)
        or (a.slug = 'five-wins' and prof.games_won + case when won then 1 else 0 end >= 5)
        or (a.slug = 'streak-3' and next_streak >= 3)
        or (a.slug = 'night-owl' and prof.games_played + 1 >= 10)
        or (a.slug = 'perfect-game' and game_type = 'quiz' and p.score >= r.total_rounds and r.total_rounds >= 5)
      on conflict do nothing;
  end loop;
  if player_count >= 3 then
    insert into public.profile_achievements(profile_id, achievement_id)
      select r.host_id, id from public.achievements where slug = 'social' on conflict do nothing;
  end if;
  update public.rooms set status = 'finished', winner_ids = winners, round_phase = 'revealed' where id = r.id;
  return true;
end $$;

revoke all on function public.finish_room_game(uuid) from public, anon, authenticated;
grant execute on function public.finish_room_game(uuid) to service_role;
