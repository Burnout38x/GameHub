-- Deploy the peer voting UI first. Remove the retired self-report options from the two built-in games.
update public.games
  set description = 'Pick truth or dare. The other players vote. Majority approval earns 1 point for a truth or 2 for a dare.',
      config = (config - 'choices' - 'scoreChoice') || '{"pickTruthOrDare":true}'::jsonb
  where slug = 'truth-or-dare' and type = 'prompt';

update public.games
  set description = 'Take turns against a two-minute clock. Only the other players can award you a point.',
      config = (config - 'choices' - 'scoreChoice') || '{"timerSeconds":120}'::jsonb
  where slug = 'two-minute-challenge' and type = 'prompt';
