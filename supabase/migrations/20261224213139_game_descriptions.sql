-- Only amend the original catalogue copy. Preserve administrator edits, prompt IDs
-- and the correct answer and option order in existing Riddle Rush rooms.
update public.games as g set description = copy.revised
from (values
  ('number-guess',
   'A secret number between 1 and 100. Take turns; fewest guesses wins.',
   'Take turns narrowing the range. Guess correctly to score more when the group uses fewer guesses.'),
  ('reverse-definition',
   'Ordinary words described in strange, indirect ways. Decode the definition first.',
   'Decode a familiar word from a strange description. Every correct answer scores.'),
  ('mental-math-duel',
   'Generated arithmetic, sequences and powers. The fastest brains take the round.',
   'Solve arithmetic, sequences and powers. Each correct answer earns a point.')
) as copy(slug, original, revised)
where g.slug = copy.slug and g.description = copy.original;

update public.prompts as p
set content = jsonb_set(content, '{options}', '["A rubber band","A boy band","A jazz band","A marching band"]')
where game_id = (select id from public.games where slug = 'riddle-rush')
  and p.content = '{"answer":"A rubber band","options":["A rubber band","A boy band","A headband","A wristband"],"question":"What kind of band never plays music?"}';
