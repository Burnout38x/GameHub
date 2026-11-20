-- Add a two-seat cooperative room to the existing live-game settlement path.
alter table public.games drop constraint if exists games_type_check;
alter table public.games add constraint games_type_check check (type in
 ('quiz','prompt','memory','guess','predict','code','rule','chain','market','solo','battle','bowl','dilemma','whot','duet','postcard'));

do $migration$
declare
  definition text;
  updated text;
  routine regprocedure;
begin
  routine := 'public.finish_live_room(uuid,integer,jsonb,jsonb,uuid[])'::regprocedure;
  definition := pg_get_functiondef(routine);
  if position('''postcard''' in definition) = 0 then
    updated := replace(definition, 'type in (''bowl'',''dilemma'',''whot'',''duet'')', 'type in (''bowl'',''dilemma'',''whot'',''duet'',''postcard'')');
    if updated = definition then raise exception 'Unexpected live settlement game list'; end if;
    definition := updated;
    updated := replace(definition, 'next_streak := case when', 'next_streak := case when next_state->>''kind''=''postcard'' then prof.current_streak when');
    if updated = definition then raise exception 'Unexpected streak calculation'; end if;
    execute updated;
  end if;
  for routine in select p.oid::regprocedure from pg_proc p where p.pronamespace='public'::regnamespace
    and p.proname in ('player_social_action','player_social_dashboard') loop
    definition := pg_get_functiondef(routine);
    if position('''postcard''' in definition) = 0 then
      updated := replace(definition, '(''predict'',''battle'',''duet'') then 2', '(''predict'',''battle'',''duet'',''postcard'') then 2');
      if updated = definition then raise exception 'Unexpected invitation capacity in %',routine; end if;
      execute updated;
    end if;
  end loop;
end $migration$;

insert into public.games (slug,name,description,emoji,type,config,is_active,sort_order)
values ('postcards-for-two','Postcards for Two','Open a mystery ticket, make a scene together and stamp a postcard for your shared album.','💌','postcard','{}',true,5)
on conflict (slug) do nothing;
