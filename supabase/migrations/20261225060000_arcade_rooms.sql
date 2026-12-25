-- These games use the same versioned live room, social invitations and settlement
-- as other online games. Preserve the existing policies, grants and role checks.
alter table public.games drop constraint if exists games_type_check;
alter table public.games add constraint games_type_check check (type in
 ('quiz','prompt','memory','guess','predict','code','rule','chain','market','solo','battle','bowl','dilemma','whot','duet','postcard','lagoon','racing'));

do $migration$
declare
  definition text;
  updated text;
  routine regprocedure;
begin
  routine := 'public.finish_live_room(uuid,integer,jsonb,jsonb,uuid[])'::regprocedure;
  definition := pg_get_functiondef(routine);
  if position('''racing''' in definition) = 0 then
    updated := replace(definition, 'type in (''bowl'',''dilemma'',''whot'',''duet'',''postcard'')',
      'type in (''bowl'',''dilemma'',''whot'',''duet'',''postcard'',''lagoon'',''racing'')');
    if updated = definition then raise exception 'Unexpected live settlement game list'; end if;
    -- No driver reached the start line. Do not count a missed ready check as a played match.
    definition := updated;
    updated := replace(definition, 'select count(*) into player_count from public.room_players where room_id=r.id;',
      $close$if next_state->>'kind'='racing' and next_state->>'startAt' is null then
      update public.rooms set status='finished', round_phase='revealed', winner_ids='{}', round_state=next_state where id=r.id;
      return true;
    end if;
    select count(*) into player_count from public.room_players where room_id=r.id;$close$);
    if updated = definition then raise exception 'Unexpected live settlement player count'; end if;
    execute updated;
  end if;
  for routine in select p.oid::regprocedure from pg_proc p where p.pronamespace='public'::regnamespace
    and p.proname in ('player_social_action','player_social_dashboard') loop
    definition := pg_get_functiondef(routine);
    if position('''racing''' in definition) = 0 then
      updated := replace(definition, '(''predict'',''battle'',''duet'',''postcard'') then 2',
        '(''predict'',''battle'',''duet'',''postcard'',''lagoon'',''racing'') then 2');
      if updated = definition then raise exception 'Unexpected invitation capacity in %',routine; end if;
      execute updated;
    end if;
  end loop;
end $migration$;

insert into public.games (slug,name,description,emoji,type,config,is_active,sort_order)
values
('eko-circuit','Eko Circuit','Race a friend on the Lagos waterfront or take on five rivals solo. Steer through bends and time your nitro.','🏁','racing','{}',true,6),
('lagoon-launch','Lagoon Launch','Pull back and release to topple the towers. Take on shuffled scenes solo or challenge a friend to beat your total.','🌅','lagoon','{}',true,7)
on conflict (slug) do nothing;
