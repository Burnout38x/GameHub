-- A null limit preserves the original room rules, including two-seat legacy duets.
alter table public.rooms add column if not exists seat_limit smallint
  check (seat_limit between 2 and 10);

-- Preserve the social functions' membership checks, visibility rules and grants.
-- The dashboard, invitation sender and invitation recipient use the host's limit.
do $migration$
declare
  routine regprocedure;
  definition text;
  old_cap text;
  new_cap text;
  prefix text;
  is_action boolean;
begin
  for routine in select oid::regprocedure from pg_proc
    where pronamespace = 'public'::regnamespace
      and proname in ('player_social_action', 'player_social_dashboard')
  loop
    definition := pg_get_functiondef(routine);
    if position('r.seat_limit' in definition) > 0 then continue; end if;
    is_action := position('player_social_action' in definition) > 0;
    prefix := case when is_action then '' else 'g.' end;
    old_cap := format($expr$case when %1$stype in ('predict','battle','duet','postcard','lagoon','racing') then 2 when %1$stype in ('market','whot') then 4 else 10 end$expr$, prefix);
    if position(old_cap in definition) = 0 then
      raise exception 'Review the invitation capacity in %', routine;
    end if;
    new_cap := format($expr$case
      when %1$sslug = 'tidebound' then least(coalesce(r.seat_limit,2),4)
      when %1$sslug in ('word-vault','bank-shot-bay') then coalesce(r.seat_limit,2)
      when %1$stype = 'guess' then coalesce(r.seat_limit,10)
      else %2$s end$expr$, prefix, old_cap);
    definition := replace(definition, old_cap, new_cap);
    if is_action then
      -- Serialize accepting a friend invite with code joins and match starts.
      -- The transaction releases this token before returning, or rolls it back.
      definition := replace(definition,'declare inv public.room_invitations%rowtype;',
        'declare join_token uuid := gen_random_uuid(); inv public.room_invitations%rowtype;');
      definition := replace(definition, 'insert into public.room_players(room_id,profile_id,display_name)',
        $accept$if r.seat_limit is not null and not public.claim_room_action(r.code,join_token) then
          raise exception 'The room is updating. Please retry.';
        end if;
        insert into public.room_players(room_id,profile_id,display_name)$accept$);
      definition := replace(definition, 'update public.room_invitations set status=''accepted''',
        $accept$if r.seat_limit is not null then perform public.release_room_action(r.code,join_token); end if;
      update public.room_invitations set status='accepted'$accept$);
      if position('join_token uuid' in definition)=0 or position('claim_room_action' in definition)=0 or position('release_room_action' in definition)=0 then
        raise exception 'Review the invitation join in %', routine;
      end if;
    end if;
    execute definition;
  end loop;
end $migration$;
