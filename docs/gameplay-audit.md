# GameHub gameplay audit

## What was played

All 33 active titles were played in Chromium using local production builds, isolated sessions and disposable test profiles. The 32 room games reached a recorded finish. Pocket Paradise runs on the device. Browser controls cover the critical actions. Longer matches also use the authenticated game endpoints to submit legal moves, exercise invalid ones, and compare results for each seat. The sample covers representative devices and deals. It cannot rule out issues on other devices or connections.

| # | Game | Checks |
|---|---|---|
| 1 | Brain Bowl | Used the private 50/50 hint, locked both answers and played the double-point finale. Verified speed scoring against correct-answer totals. |
| 2 | What Would You Do? | Played Read the Room and Hot Seat. Both hid the first pick, revealed together and converted match points to leaderboard credit. |
| 3 | Whot! | Checked hidden hands, market draws and rejected out-of-turn and repeated moves. Completed a 103-move hand. |
| 4 | Between Us | Swapped partners. Tested review, rejection, reload, matching results, rematch and early departure. |
| 5 | Which of Us? | Both modes completed six cards including a pass. A 5–5 prediction tie credited both leaders. Shared mode recorded no competitive win. |
| 6 | Fortress Feud | Confirmed private builds and rejected a stale launch. The duel took seven turns. The co-op team won together in fourteen. |
| 7 | Postcards for Two | Alternated leads across two stops, sealed private notes and reopened the stamped album after reload. |
| 8 | Bank Shot Bay | Played a 3–3 tie. Ten seats also received one identical result table in a larger match. |
| 9 | Eko Circuit | Verified side contact, dropout, rejoin, refresh and a repeated checkpoint. Both drivers saw the same finish order and times. |
| 10 | Lagoon Launch | Watched the other player aim, launch and trigger Gust. Checked missed updates, replay, mid-flight reload and synchronized three- and six-scene finishes. |
| 11 | Tidebound | Compared the duo, three-seat and four-seat results and checked turn progression after a fleet left. |
| 12 | Doctor Dash | Answered a medical question correctly and incorrectly. Checked private choices and a shared top score. |
| 13 | Word Vault | Checked hidden guesses, synchronized results for ten, and a departure that settled the last word. Verified host transfer and rematch limits. |
| 14 | Animal Guess Battle | Played Easy and Hard, including private guesses and a ten-seat finish. Completed a solo replay. |
| 15 | Riddle Rush | Checked a wrong answer, a tie and a timed round with one missing answer. Clarified 34 ambiguous clues. |
| 16 | Emoji Movie Guess | Checked that guessing and revealing the same emoji clue paid the correct seats once. |
| 17 | Movie Trivia | Tested an invalid choice, answer secrecy, reload, a win and a tie. |
| 18 | Never Have I Ever | Verified the player who selected the counted reaction got the point in each tested seat. |
| 19 | Would You Rather | Tested split and matching choices. Agreement earns both players credit without awarding competitive wins. |
| 20 | Truth or Dare | Reproduced self-scoring, then rejected it on both screen and server. Checked a two-point dare, one-point truth, zero-point skip, ties, privacy, replacement and ten turns. |
| 21 | 2-Minute Challenge | Ran the full 120 seconds, blocked self-approval and restarts, then swapped roles. Checked four- and ten-player decisions and devices with clocks 30 minutes apart. |
| 22 | Memory Match | Flipped a mismatch, rejected repeated and stale flips, hid the pair, reloaded and completed the board with four matches. |
| 23 | Number Guess Battle | Verified both difficulties, hidden Hard guesses, a ten-seat result and solo replay. |
| 24 | Mystery Card | Checked concealed answers and a shared-screen handoff. Tested expiry with a suspended tab and revised 14 clues, restoring a previously filtered question. |
| 25 | Reverse Definition | Checked private answers, a tie and local expiry. Updated 17 clues so the intended answer is clearer. |
| 26 | Mental Math | Played the timed arithmetic quiz. Independently recalculated all 60 published answers, including sequences and operator precedence. |
| 27 | Know Your Partner | Tested the private subject answer, partner prediction and alternating roles. Checked the shared-device handoff too. |
| 28 | Who Remembers It Better? | Compared shared answers and checked that only the designated reviewer could settle a disputed pair. |
| 29 | Code Crackers | Entered a leading zero, checked exact and misplaced digits, tested equal first-pass scores and exhausted a Hard code. A failed write rolled back. |
| 30 | Rule Discoverer | Blocked repeated tests and eliminated rules. Checked the zero-point floor, one-point deduction, five-point award and rotated opener. |
| 31 | Word Association Chain | Verified neutral voting, preserved ballots on departure, rejected replay of a removed link and resolved a challenged final word. |
| 32 | Pocket Paradise | Ran 29 Chromium checks including building, placement, theme changes and layouts from phone to desktop. |
| 33 | Market Day | Bought property, traded a coin for supplies and rejected an old action. Verified all ten rounds against expected prosperity and winners. |

## Judging and timing

- Truth or Dare used to give the performer the Completed button. Now the actor picks a card and may skip it for zero. Only other seats can award one point for a truth or two for a dare.
- The previous 2-Minute Challenge already rejected self-awards on the server. The new UI names the roles. The performer may skip before starting. Once started, the timer cannot be restarted, and judges may still decide after expiry whether the act finished in time.
- The server counts one private vote per current judge and requires a strict majority. A tie earns zero. A departing judge triggers a recount. A replacement performer must start fresh. Both ten-player runs required five votes and gave everyone one turn.
- Two simulated phones with clocks set fifteen minutes ahead and behind used to display 0 and 120 seconds with 116 remaining. Both now follow one server deadline. Quizzes and Word Chain use the same clock.
- On a shared device, the handoff screens identify the next voter. A shared phone cannot authenticate who physically taps the screen.

## Repeatable local checks

Use an isolated database with migrations, game content and eleven disposable local logins. Point GAMEHUB_URL and NEXT_PUBLIC_SUPABASE_URL to loopback HTTP servers. Set the local SUPABASE_SERVICE_ROLE_KEY, CHROMIUM_PATH and GAMEHUB_QA_USERS. The last variable is a path outside the repository to a JSON array of records containing an id and a Playwright cookie object for each profile. Set GAMEHUB_SHOTS to save screenshots. Never commit credentials. The room fixtures reject non-loopback URLs.

```sh
npm test
npm run lint
npm run build
# With the local production server running
export TSX_TSCONFIG_PATH=tsconfig.test.json
node scripts/test-catalogue.mjs --check-copy
node scripts/test-peer-judging.mjs --real-clock
node scripts/test-full-party.mjs
node scripts/test-room-clocks.mjs
node scripts/test-card-rooms.mjs
node scripts/test-puzzle-rooms.mjs
node scripts/test-social-rooms.mjs
node --import tsx scripts/test-board-rooms.mjs
node scripts/test-pair-rooms.mjs
node --import tsx scripts/test-group-rooms.mjs
GAMEHUB_SIX_SCENES=1 node scripts/test-arcade-rooms.mjs lagoon-launch
node scripts/test-arcade-rooms.mjs eko-circuit --race-recovery
node --import tsx scripts/test-practice.mjs
QA_APP_URL="$GAMEHUB_URL" QA_OUTPUT_DIR="$GAMEHUB_SHOTS" node scripts/test-pocket-browser.mjs
node scripts/test-solo-opponents.mjs
node scripts/test-lagoon-skills.mjs
node scripts/test-lagoon-focus.mjs
node --import tsx scripts/test-local-games.mjs
```

## Rollout

Install the service-only commit_puzzle_move migration before serving the new puzzle routes. It saves a board, points, any replacement secret and the final result in a single transaction. Only after the revised challenge UI is served should the peer_judging_cards migration remove the retired options. The clue revision migration updates only matching titles, original questions and answer keys. No account changes are needed.
