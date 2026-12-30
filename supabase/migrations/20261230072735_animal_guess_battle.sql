-- Existing room types keep room limits, locking and score settlement in one place.
insert into public.games (slug, name, description, emoji, type, config, is_active, sort_order)
values
  ('animal-guess', 'Animal Guess Battle', 'Name the mystery animal as its clues unfold. Try familiar favourites together or solve harder clues with private guesses.', '🐾', 'guess', '{}', true, 12),
  ('between-us', 'Between Us', 'Guess your partner’s favourites and share the little things you notice. Only your partner can give you a point.', '💞', 'duet', '{}', true, 3),
  ('bank-shot-bay', 'Bank Shot Bay', 'Pull back, bank off the rails and land in the rings. Face a friend on a series of trickier tables.', '🎯', 'duet', '{}', true, 6),
  ('tidebound', 'Tidebound', 'Outmanoeuvre a rival fleet on a shifting map of islands. Secure a line or spend your only ferry to steal the lead.', '⛵', 'duet', '{}', true, 8),
  ('word-vault', 'Word Vault', 'Crack the same scramble on separate phones. Spend points on clues or risk your last attempt.', '🔐', 'duet', '{}', true, 10)
on conflict (slug) do nothing;

update public.games
set description = 'Narrow a shared range on Easy, or chase a secret number up to 1,000 with private hints on Hard.'
where slug = 'number-guess' and description = 'Take turns narrowing the range. Guess correctly to score more when the group uses fewer guesses.';
