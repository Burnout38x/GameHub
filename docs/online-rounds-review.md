# Online round review

These 18 games use the shared scoreboard and one of eight round screens. Each row lists the game-specific checks. Other games use separate boards or live views.

| Game | Checks |
| --- | --- |
| Doctor Dash | Keep the answer and medical fact hidden until reveal. Show the correct choice and points after everyone answers. |
| Riddle Rush | Preserve option order across polls. Accept one choice per person and display the correct solution after reveal. |
| Emoji Movie Guess | Toggle the hint before guessing, then lock the choice while the room refreshes. |
| Movie Trivia | Keep other answers and score changes private. Reject a premature reveal. |
| Never Have I Ever | Add one to the count for “I Have” and zero for “Never”. Resolve only the active player in Spotlight. |
| Would You Rather | Require two players. Award one point each for unanimous choices, including when someone leaves before answering. Show the shared total without competitive ranks. |
| Truth or Dare | Keep cards face down until the current player chooses. Award two for a completed dare, one for a truth and zero for a skip. Pass the turn correctly if a player leaves after reveal. |
| 2-Minute Challenge | Only the current player can start or reset the shared countdown. A skip earns zero. Completion requires starting the timer, including after a reset. Players can report their result at expiry. Reset for a replacement player and remove the timer at reveal. |
| Memory Match | Respect the chosen theme, conceal face-down cards, reject stale flips, hide a missed pair after its peek and retain the turn for a match. |
| Number Guess Battle | Narrow the legal range after each clue, reject eliminated numbers and calculate points from the total guesses this round. |
| Mystery Card | Label the clue, verify the correct answer and mark the chosen response with text as well as colour. |
| Reverse Definition | Show the word-finding instruction and verify that the correct choice scores once. |
| Mental Math | Fit four numerical choices in a two-column grid and display the correct result at reveal. |
| Know Your Partner | Only the subject can answer first. Show whose turn it is to guess, award the guesser and swap roles on the next question. |
| Who Remembers It Better? | Keep text private during collection. Award both for exact matches or for a match agreed by the deciding player. Show their shared count. |
| Code Crackers | Support leading zeroes, reject repeated digits and previous attempts, undo one digit and show the current reward. |
| Rule Discoverer | Check all rules for one solution among the four options. Reject invalid examples and disable eliminated guesses. |
| Word Association Chain | Round the requested length to complete turns for everyone at start and preview the adjusted total in the lobby. Block repeated and expired challenges, restrict votes to uninvolved players, hide individual votes and allow review of the last word. |

## Results and departures

A player leaving a fully scored final reveal no longer erases the result. An unresolved private choice stays private. Competitive results require a positive score in standard games. Positive ties still award joint wins.

The migration `20261224213135_shared_room_results.sql` keeps points and games played for Would You Rather and Who Remembers It Better? without changing wins or streaks. It applies to future completions and leaves historical statistics unchanged. The SQL checks in `tests/room-results.sql` run in a transaction and roll back the fixtures.

With two players, Read the Room now asks for the other person's choice. Groups still predict the most popular choice, including ties. A single answer at timeout earns no points. Hot Seat keeps its own rules.

## Verification

The focused tests cover scoring, privacy, countdown recovery, input constraints, progress and turn indicators. Run them from the repository root.

```sh
TSX_TSCONFIG_PATH=tsconfig.test.json node --import tsx --test tests/{game-logic,multiplayer-rules,truth-or-dare,exit-results,live-games}.test.ts tests/{room-ui,online-rounds,room-settings,fortress-results}.test.tsx
```

The browser layout sweep rendered the 18 game screens with the shared scoreboard in Chromium at widths of 320, 390 and 1280 CSS pixels. It checked horizontal overflow at each size and captured an action from each game on the smallest phone layout. Those isolated screens used fixture data and intercepted requests.

A second sweep opened all 18 rooms in a local production build using seeded test accounts and a local PostgreSQL database. The host used Chromium at 375 CSS pixels. Additional players joined through the room API. Each game received a browser action and follow-up checks against server state. All 18 scenarios passed. The quiz checks included submission, a private waiting state, reveal, scoring and finish. For the other games the checks targeted the actions above. Seven additional API scenarios covered split votes, timed quiz expiry, Word Chain expiry, Memory Match theme selection, turn transfers, closing private rooms and Rule Discoverer input.

The last move now appears with the final scores for Number Guess Battle, Code Crackers, Rule Discoverer, Memory Match and Word Association Chain. The five result summaries and the final Code Crackers button state were checked separately in component tests and isolated Chromium layouts after the local production build.

The checks used representative rounds and settings. They did not exhaust every deck, player count, browser or network failure. The local fixtures supplied known correct answers and secret values for deterministic checks. No production database was used.
