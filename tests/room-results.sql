-- Runs inside the isolated database suite. Never keep the temporary players or rooms.
begin;
do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  rid uuid;
  scenario record;
  played integer := 0;
  points integer := 0;
begin
  insert into auth.users(id, raw_user_meta_data)
    select id, jsonb_build_object('username', 'audit_' || left(id::text, 12)) from unnest(array[a,b]) id;
  update public.profiles set current_streak = 2, best_streak = 2 where id in (a,b);
  for scenario in select * from (values
    ('would-you-rather', 2, false, 2),
    ('who-remembers',    3, false, 2),
    ('who-remembers',    0, false, 2),
    ('riddle-rush',      0, false, 0),
    ('know-your-partner',1, true,  1)
  ) as cases(slug, score, win, streak) loop
    insert into public.rooms(code, host_id, game_id, status, total_rounds)
      select upper(left(gen_random_uuid()::text, 6)), a, id, 'playing', 4
      from public.games where slug = scenario.slug returning id into strict rid;
    insert into public.room_players(room_id, profile_id, display_name, score)
      values (rid, a, 'Ada', scenario.score), (rid, b, 'Bayo', scenario.score);
    if not public.finish_room_game(rid) then raise exception 'Failed to finish %', scenario.slug; end if;
    if public.finish_room_game(rid) then raise exception 'Duplicate finish %', scenario.slug; end if;
    played := played + 1;
    points := points + scenario.score;
    if not exists (select 1 from public.rooms where id = rid and status = 'finished'
         and cardinality(winner_ids) = (case when scenario.win then 2 else 0 end)
         and (not scenario.win or winner_ids @> array[a,b])) then
      raise exception 'Wrong winners for % score %', scenario.slug, scenario.score;
    end if;
    if (select count(*) from public.match_history where room_id = rid and won = scenario.win and score = scenario.score) <> 2 then
      raise exception 'Wrong history for %', scenario.slug;
    end if;
    if (select count(*) from public.profiles where id in (a,b) and games_played = played and total_points = points
         and games_won = scenario.win::integer and current_streak = scenario.streak and best_streak = 2) <> 2 then
      raise exception 'Wrong totals or streak for %', scenario.slug;
    end if;
    if not scenario.win and exists (
      select 1 from public.profile_achievements pa join public.achievements ach on pa.achievement_id = ach.id
      where pa.profile_id in (a,b) and ach.slug in ('first-win', 'streak-3')
    ) then raise exception 'Unearned achievement for %', scenario.slug; end if;
  end loop;
end $$;
rollback;
