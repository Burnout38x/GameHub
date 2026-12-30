# Pass-and-play review

All 13 games in [the local catalogue](../src/lib/local-games/catalog.ts) have a scripted playthrough in [test-local-games.mjs](../scripts/test-local-games.mjs). The runner visits each game in catalogue order and fails if an entry has no check. It checks the setup, follows the turns through a result, verifies the score and returns to settings. The arcade games also go through the mode chooser.

Truth or Dare and 2-Minute Challenge use online rooms. Their performer and judge permissions belong to the [room tests](../scripts/test-peer-judging.mjs). In a shared-device game, the app hides private decisions and names the next player. The group has to hand the device to that person.

## Checks by game

| Game | Rule or behaviour | What we tested |
| --- | --- | --- |
| Eko Circuit | The second driver races a replay of the first driver. The faster time wins. | Ran two 4.8 km sprints, used nitro and braking, paused and resumed, and compared the displayed times and gap to the saved runs. |
| Lagoon Launch | Each pair of turns uses the same fort. Each player uses a bird once. The three scene scores add up to the match total. | Launched six shots. Checked the active player, available birds, each scorecard cell, winner, first and final shot replays and zeroed scores on rematch. |
| Which of Us? | Players pick privately and can pass a card after the first choice. Passed cards do not count in the results. | Played six cards in each mode, alternated the first pick, passed the last card and verified 80% agreement and a 5–4 prediction result. |
| Brain Bowl · Buzzer Duel | The first buzz locks out the other player. An incorrect or expired answer allows one steal. | Checked the signed-out response, signed in with a local fixture, dealt six questions and tested back-to-back buzzes, a steal, an unanswered question and a 300–0 finish. |
| What Would You Do? | The hot-seat choice stays private during guesses. Only the other players can earn points for that turn. | Rotated three hot seats, checked the list of eligible guessers on every reveal and verified the 2–1–0 podium. |
| Mystery Card | A suspended phone does not extend the deadline. In individual mode, the next clue and timer wait for the next player to tap **Reveal my clue**. | Played a five-question race with a wrong-answer lockout, penalty and timeout. Played four individual turns, waiting 30 seconds during each handoff. Both players still had the full time and tied at 240. |
| Know Your Partner | The handoff hides answers. Players can end the session during handoff and feedback. | Played both roles, five questions each. Verified nine correct predictions out of ten, the instant feedback lock and exit during feedback. |
| Code Crackers | The guess limit covers complete cycles. Each player's first guess is worth the same. A repeated code costs no turn. | With five players, checked a 15-turn budget, undo, feedback, a rejected duplicate, three opening players and a 130-point first-guess award. |
| Word Association Chain | The author and challenger never vote. Every neutral voter has a private handoff. A majority removes the word and reverses its award. A tie keeps it. | Played 16 turns. Checked duplicate names and words, the two eligible voters, a hidden draft, the paused clock, a split vote and a successful challenge on the final word. |
| Reverse Definition | A late answer cannot score. A miss locks out that player. The next buzzer gets a fresh answer clock. | Played ten clues, including an incorrect answer and an expired answer, and verified the 980–250–0 scores. |
| Mental Math Duel | A wrong answer locks only that side for three seconds. A delayed tap cannot win an expired round. | Computed answers independently for ten puzzles, tested a lockout, an opponent win and a timeout, and verified 1190–140. |
| Rule Discoverer | Each player opens the same number of rounds. Duplicate evidence leaves the turn intact. Incorrect rules stay ruled out. | Rotated four openers independently of the solvers. Rejected a decimal and an equivalent number with a leading zero. Reopened the same choices and finished with four equal scores. |
| Who Remembers It Better? | Exact matches count automatically. Partners decide whether similar answers match. Exiting clears private answers and cancels pending scoring. | Used five custom memories, rejected blank input and compared exact, close and ambiguous answers. Checked three matches out of five and exit during handoff. |

The [component tests](../tests/local-game-flows.test.tsx) additionally cover stale input before the next timer tick, stale ballots, the two-player case with no neutral voter, four neutral votes in a six-player game, and leaving during a pending score update. The [logic tests](../tests/local-games.test.ts) check filtered decks, generated puzzles, distinct visible names, tied rankings and challenge scoring.

## Reproduce the checks

Use a running Next.js instance on `127.0.0.1` with local test data. The browser runner blocks external requests. Brain Bowl needs a local test session in the same authentication fixture as that server. Set `GAMEHUB_QA_USERS` to a private JSON file containing an array of objects with a Playwright `cookie` and its loopback `url`. Other games work signed out.

```sh
TSX_TSCONFIG_PATH=tsconfig.test.json node --import tsx --test tests/local*.ts*

export GAMEHUB_URL=http://127.0.0.1:3000
export GAMEHUB_QA_USERS=/path/to/local-test-users.json
export GAMEHUB_SHOTS=/tmp/gamehub-pass-play
node --env-file=.env.local --import tsx scripts/test-local-games.mjs
GAMEHUB_DESKTOP=1 node --env-file=.env.local --import tsx scripts/test-local-games.mjs
```

Append one or more slugs to run a subset. Set `CHROME_PATH` if Chromium is outside `/usr/bin/chromium`. The optional screenshot directory receives a JSON summary and the captured stages for each title. Desktop captures go in its `desktop` subdirectory.

The mobile run checks the standard setup at 320 × 568, gameplay at 375 × 812 and the arcade games at 844 × 390. The bright-theme run uses 1280 × 800 with touch enabled. The runner checks for horizontal overflow and page errors. It uses a controlled clock and repeatable draws for selected tests. The two arcade games use their graphics fallbacks. See [the release review](release-review.md) for earlier coverage of Lagoon Launch links.

These checks cover specific scenarios in Chromium. Real phone keyboards, other browsers, WebGL and every combination of settings require separate verification.
