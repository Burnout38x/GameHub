-- Store each puzzle move, its points, the next secret and any final result together.
-- A failed write leaves the previous move playable. Only server-validated moves get here.
create or replace function public.commit_puzzle_move(
  target_room_id uuid, expected_round integer, expected_turn uuid, expected_state jsonb,
  next_state jsonb, next_turn uuid, next_round integer,
  next_secret jsonb default null, settle_result boolean default false, departing_player uuid default null
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare
  r public.rooms%rowtype;
begin
  select * into r from public.rooms where id = target_room_id for update;
  if not found or r.status <> 'playing' or r.current_round is distinct from expected_round
    or r.turn_player_id is distinct from expected_turn or r.round_state is distinct from expected_state
    or not exists (select 1 from public.games where id = r.game_id and type in ('chain','rule','code','memory','guess'))
    then return false;
  end if;

  if departing_player is not null then
    delete from public.room_players where room_id = r.id and profile_id = departing_player;
    if not found then return false; end if;
    if r.host_id = departing_player then
      select profile_id into r.host_id from public.room_players where room_id = r.id order by joined_at, id limit 1;
    end if;
  end if;

  if next_secret is not null then
    insert into public.room_secrets(room_id, secret) values (r.id, next_secret)
    on conflict (room_id) do update set secret = excluded.secret;
  end if;

  update public.room_players as p set score = s.points::integer
    from jsonb_each_text(next_state->'puzzleScores') as s(player, points)
    where p.room_id = r.id and p.profile_id = s.player::uuid and p.score is distinct from s.points::integer;
  update public.rooms set round_state = next_state, turn_player_id = next_turn,
    current_round = next_round, host_id = r.host_id where id = r.id;
  if settle_result then
    if not public.finish_room_game(r.id) then
      raise exception 'Could not settle puzzle result';
    end if;
  end if;
  return true;
end $$;

revoke all on function public.commit_puzzle_move(uuid,integer,uuid,jsonb,jsonb,uuid,integer,jsonb,boolean,uuid) from public, anon, authenticated;
grant execute on function public.commit_puzzle_move(uuid,integer,uuid,jsonb,jsonb,uuid,integer,jsonb,boolean,uuid) to service_role;
