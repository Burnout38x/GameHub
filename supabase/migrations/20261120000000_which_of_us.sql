-- Which of Us? uses the existing private room reads and atomic live-game settlement.
alter table public.games drop constraint if exists games_type_check;
alter table public.games add constraint games_type_check check (type in
 ('quiz','prompt','memory','guess','predict','code','rule','chain','market','solo','battle','bowl','dilemma','whot','duet'));

-- Find this pair’s previous rooms without scanning membership for every couple.
create index if not exists room_players_profile_room_idx on public.room_players (profile_id,room_id);

do $migration$
declare
  definition text;
  updated text;
  routine regprocedure;
begin
  routine := 'public.finish_live_room(uuid,integer,jsonb,jsonb,uuid[])'::regprocedure;
  definition := pg_get_functiondef(routine);
  if position('''duet''' in definition) = 0 then
    updated := replace(definition, 'type in (''bowl'',''dilemma'',''whot'')', 'type in (''bowl'',''dilemma'',''whot'',''duet'')');
    if updated = definition then raise exception 'Unexpected live-game settlement definition'; end if;
    definition := updated;
    -- A cooperative comparison or an entirely passed deck has no competitive outcome.
    updated := replace(definition, 'next_streak := case when won', 'next_streak := case when next_state->>''kind''=''duet'' and (next_state->>''mode''=''sync'' or (next_state->''summary''->>''answered'')::integer=0) then prof.current_streak when won');
    if updated = definition then raise exception 'Unexpected win-streak calculation'; end if;
    execute updated;
  end if;

  for routine in select p.oid::regprocedure from pg_proc p where p.pronamespace='public'::regnamespace
    and p.proname in ('player_social_action','player_social_dashboard') loop
    definition := pg_get_functiondef(routine);
    if position('''duet''' in definition) = 0 then
      updated := replace(definition, '(''predict'',''battle'') then 2', '(''predict'',''battle'',''duet'') then 2');
      if updated = definition then raise exception 'Unexpected invitation capacity in %', routine; end if;
      execute updated;
    end if;
  end loop;
end $migration$;

insert into public.games (slug, name, description, emoji, type, config, is_active, sort_order)
values ('which-of-us','Which of Us?','Who’s the romantic one? Pick a name in secret, compare answers or predict your partner’s pick.','💌','duet','{}',true,4)
on conflict (slug) do nothing;
