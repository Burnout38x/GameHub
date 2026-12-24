# GameHub · Mobile and game review

This release covers 28 distinct games. Twenty-five use online rooms. The game library groups different ways of playing the same game on a single card.

## Mobile navigation

The mobile header was static, so its stacking order no longer kept the menu above the isolated artwork. The old test checked that the menu opened. The new test checks the element under each tap, dismisses the panel, verifies keyboard focus and navigates through a link. It covers short landscape screens as well as portrait. Signed-in checks use loopback fixtures only.

## Screen changes

| # | Game | What changed |
| ---: | --- | --- |
| 1 | Brain Bowl | Topic, countdown, available points, streak and answered count stay together on the question screen. |
| 2 | What Would You Do? | A single list has separate columns for your choice and your prediction. The live timer stays above long scenarios. |
| 3 | Whot! | The compact hand and match finder keep legal plays reachable on phones. |
| 4 | Which of Us? | The choice seals distinguish players even if they share an initial. The prediction and reveal stay separate. |
| 5 | Fortress Feud | The build hint sits outside the canvas. The budget, ammunition, royal count and lock action fit on a narrow screen. |
| 6 | Postcards for Two | Four stages show who writes next and when the private message appears. A character count helps prepare a note. |
| 7 | Doctor Dash | Added a clinical question card, pulse marker and compact timed answer grid. |
| 8 | Riddle Rush | The clock sits beside the riddle heading. The score strip identifies the player answering. |
| 9 | Emoji Movie Guess | Film-strip artwork frames the clue. The hint can be opened or closed without resetting the clock. |
| 10 | Movie Trivia | The clapperboard and marquee distinguish film trivia from picture clues. |
| 11 | Never Have I Ever | The unselected answers are visually equal. Players see the counting and disclosure rules before answering. |
| 12 | Would You Rather | The A and B controls lead into a split result showing where the group agreed. |
| 13 | Truth or Dare | Separate colors and point values distinguish the two decks. The active player can skip. |
| 14 | 2-Minute Challenge | The performer starts or skips before the clock starts. After that, only observers see Approve and Deny. |
| 15 | Memory Match | Card backs, match indicators and pair progress make the board readable without depending on color alone. |
| 16 | Number Guess Battle | A continuous bar shows the remaining interval. Empty guesses are disabled. |
| 17 | Mystery Card | The stacked clue card, clock and short answer grid reduce scrolling. A new book clue replaces one that also described a notebook. |
| 18 | Reverse Definition | The dictionary card distinguishes the clue. A lone final buzzer fills the last row on a shared device. |
| 19 | Mental Math Duel | The equation sits on graph paper. The two-column keypad and lockout feedback keep timed play legible. |
| 20 | Know Your Partner | Answer, prediction and reveal stages identify the active partner without revealing the saved choice. |
| 21 | Who Remembers It Better? | A lined card, private text area and counter lead into comparison and a shared decision. |
| 22 | Code Crackers | Empty slots, keypad focus and a guess log make repeated digits and attempts easier to spot. Keyboard digits, undo and clear work inside the keypad. |
| 23 | Rule Discoverer | Accepted and rejected examples sit side by side. The test form folds away, keeping rule choices and errors visible. |
| 24 | Word Association Chain | The countdown sits beside the current word. Invalid, used and rejected links receive immediate feedback. |
| 25 | Market Day | Jump between the board, actions and contracts. The route list shows all available destinations with fees. |
| 26 | Pocket Paradise | The charter shows the next medal and remaining services. Mobile previews bring Build into view and return to the board after Build or Cancel. |
| 27 | Lagoon Launch | Launch three birds at sailor pigs on destructible towers. Landscape play fills the screen. Inspect the towers, adjust aim or drag to shoot, and follow the impact in 3D. Calm and sea breeze have separate starting aims. |
| 28 | Eko Circuit | A landscape sprint runs against five computer rivals or one recorded run. Touch and keyboard steering, braking, nitro, automatic portrait pause and replay links work without an account. |

## Checks and limits

- The browser review uses 320, 375 and 1280 pixel views of all 25 room setups, lobbies and first turns. Local fixtures have shortened decks. All eleven shared-device games that also have a room route received separate tests with touch-sized screens.
- The two-player challenge changed roles after approval and then denial. Three seats exercised a tie. Four seats exercised a majority. The server rejected performer votes, repeated votes, reset attempts and premature advances. A departing judge changed the threshold. A departing performer invalidated the old votes. The group can judge after time expires.
- Lagoon Launch checks cover shared play, handoffs between two isolated browsers, matching forecasts, draw, replay, invalid links and rematch. The landscape check verifies visible piglets in a captured WebGL frame, controls after rotation, and the illustrated version with WebGL disabled.
- Eko Circuit checks cover steering, brake, multi-touch, rotation, short taps, local best time and replay on a second browser. Both link games are casual asynchronous challenges. Neither game has a public leaderboard. Link holders can repeat a challenge.
- Chromium and WebKit emulate browser dimensions and input. This review does not establish physical phone performance or full assistive technology support. The design reviewers are AI agents, some of whom contributed code. Their scores are subjective.
- Run `npm test`, `npm run lint` and `npm run build`. With a running app, use `GAMEHUB_URL=http://127.0.0.1:3000 node scripts/test-menu.mjs`, `node scripts/test-lagoon.mjs`, `node scripts/test-lagoon-landscape.mjs` and `node scripts/test-racing.mjs`. Set `CHROMIUM_PATH` if Chromium is outside /usr/bin.

## Balance checks

Each row records one sequential review using local code and fixtures. The simulations used deterministic seeds. They describe automatic test scenarios. Real players may perform differently. "Kept" means the checks did not justify a rule change.

| Game | Evidence and decision |
| --- | --- |
| Brain Bowl | Kept. Over 1,000 mixed 30-question matches, each section supplied 3–4 unique questions and correct positions occurred 7,555 / 7,477 / 7,458 / 7,510 times. At half time a correct answer rises from 750 to 1,050 on a five-answer streak and then caps. The same formula applies to every seat. |
| What Would You Do? | Kept. All topics at 2–10 players and requested lengths 6, 10, 20 and 30 dealt complete, repeat-free Hot Seat cycles. A reader gets 100 and the seat gets 50 per correct reader. A pair must predict one another, and a lone answer at timeout gives no credit. |
| Whot! | Changed online opening seat. In 4,000 equal level-2 bot hands per table size with split tie credit, first versus last won 51.2% vs 48.8% for two, 34.9% vs 31.8% for three, 26.1% vs 23.8% for four. New tests across 2,000 seeds per size verify random opening seats and clockwise rotation. |
| Which of Us? | Kept. Enumerating all 16 binary answer and prediction combinations in both submission orders gave each seat 16 correct predictions out of 32. Passing removes both picks before disclosure. The existing rematch test covers 72 unique cards. |
| Fortress Feud | Changed. A quitter could earn up to 100 fortress points by leaving as soon as both sides fired. The new test plays two low-power shots and checks a concession from each side separately. The quitter gets 0, the opponent keeps normal victory credit. Earlier departures, draws and cooperative scoring are unchanged. In 60 same-design level-3 bot duels, sides won 27 vs 33 with no draws. This sample did not justify changing the firing order. |
| Postcards for Two | Kept. The three Postcards tests passed, including a 24-ticket exhaustion check. At 2, 4 or 6 stops each partner leads equally often. Completing both lines and two different players’ stamps is required for the shared point. No independent winner is credited. |
| Doctor Dash | Changed quiz decks to reject malformed options, skip repeated visible clues, and strip the editor’s answer-first ordering from public data. The local test deck of 10 identical easy rows became one playable card. All 30 hard questions remained. These are local fixture counts. |
| Riddle Rush | Shared quiz fix. All 10 easy riddles with four options passed. Ten identical hard fixture records produce one playable card. The rubber-band seed uses musical groups as distractors. One point per correct player still applies. |
| Emoji Movie Guess | Shared quiz fix. The local easy fixture had 11 records but only two different clues. The 10 hard records hold one distinct clue. A regression test checks that distinct emoji sequences under the same “Film?” prompt remain distinct. Hints remain optional and free for everyone. |
| Movie Trivia | Shared quiz fix. All 13 easy and 11 hard local four-option questions passed the new checks. Kept one point per correct player and no speed bonus because the turn and simultaneous modes use the same rules. |
| Never Have I Ever | Changed. Identical statements across category labels no longer give repeated points. A regression test checks case, spacing and empty statements. Spotlight requires enough distinct cards for a full cycle and offers Mixed difficulty or fewer players. The self-report count remains one per “I Have”. |
| Would You Rather | Changed. A repeat with reversed alternatives or a forced choice between identical options no longer qualifies for a consensus point. A test keeps different options under the same introduction. The local deck has 15 usable easy and nine usable hard scenarios, each with two choices. One legacy card paired nearly identical choices, so it is skipped until replaced. Shared credit still requires unanimity. |
| Truth or Dare | Changed. Removed repeats even if the second copy omits the category prefix. Local decks contain 41 easy and 40 hard fixture cards. The existing deal tests check that only unplayed cards and reserve cards can move into a turn. One for a truth, two for a dare, zero for skipping stays unchanged. |
| 2-Minute Challenge | Changed. Repeated task IDs with identical text no longer create extra turns. A full cycle needs one distinct task per player. The performer may skip before the timer begins. Other players judge the task after start and may still vote at expiry. A majority is needed. Tests confirm the performer and stale votes cannot affect the decision, and a tie awards zero. |
| Memory Match | Changed. With equal perfect-recall strategies over 2,000 four-pair boards, the opener won 1,206 games versus 524 with 270 ties. For twelve pairs the opener won only 841. A random opening seat replaces fixed host priority. Scores now use a saved board baseline so retrying a failed write cannot award the same pair twice. All four local themes have 20 distinct faces and names. |
| Number Guess Battle | Changed. Taking the midpoint for every secret from 1–100 gave 58 wins to seat one and 42 to seat two. Four seats produced 17, 34, 41 and 8 wins. The initial seat is now random and each later round rotates from the previous opener, independent of the solver. Tests cover cycles for 2–10 players. |
| Mystery Card | Shared quiz fix is essential here. All 48 source records store the correct answer first. Local play already shuffles, and the online snapshot now removes source ordering. All 48 clues have distinct answers. The 24 easy and 24 hard fixture rows all passed validation. |
| Reverse Definition | Shared quiz fix. The original bank also stores every correct answer first. The online snapshot removes that ordering before display. The revised bank has 48 distinct definitions and answers. Ambiguous cues for Button, Curtain and Algorithm were rewritten and old versions excluded. This leaves 45 of 48 local legacy fixture rows playable. |
| Mental Math Duel | Changed the generator. In 2,000 seeded samples per level, 247 easy, 3 medium and 70 hard questions included obviously impossible negative choices. All generators have nonnegative answers. Sampling without replacement now keeps every choice nonnegative. Future seeds use the new generator. The matching server filter skips three of 60 local legacy cards in new rooms and keeps correct negative answers eligible in custom decks. |
| Know Your Partner | Changed. Repeated questions and impossible or forced choices are filtered. The local deck has 72 distinct, four-option questions and no hard-only cards. Turns still alternate, with only the guesser eligible for a point. Both players must get a turn. |
| Who Remembers It Better? | Changed the shared deck checks. The 60 local free-text cards stay valid while repeat questions are filtered. Creation and start use the same rules and a full pair cycle. Existing exact-match tests distinguish dates, punctuation and emoji. The shared score does not create a competitive winner. |
| Code Crackers | Changed. With four seats, an 18-turn ceiling used to allocate 5, 5, 4, 4 guesses. The new ceiling is 20, five attempts each. Tests cover 1–10 players and custom limits. The opener is random and rotates each code. Earlier correct guesses still score more. |
| Rule Discoverer | Changed. Every rule can be solved from the four starting clues. Previously a one-rule contest could end without anyone else acting. Each seat now opens the same number of fresh puzzles, starting at a random seat. Tests cover 45 combinations of table size and requested length with no repeats. A repeated example is rejected before any write or turn change, including case, whitespace and equivalent numeric spellings. |
| Word Association Chain | Changed. The next player could immediately resubmit an identical link voted out by the group and score it again. Rejected connections now stay blocked, including case variants, but a word may still connect to a different predecessor. Existing complete-cycle and independent voter checks remain. |
| Market Day | Kept. All 19 Market tests passed. In the existing 192-match strategy tournament, seats received 56, 52, 44 and 56 winner credits including ties. District sets led with 124 credits, investing received 56, orders 28 and repetitive commissions none. The set strategy merits a human playtest. Scripts alone are not enough to reprice a district. |
| Pocket Paradise | Kept. All 24 Pocket tests passed. Existing replay checks reproduced all 200 planned runs. Planned play earned 198 gold medals and 200 charters, while the immediate-points policy earned only nine charters. The planned strategy is strong, but these fixtures do not establish beginner difficulty. |
| Lagoon Launch | Added an optional deterministic sea breeze in the physics engine. Each opponent receives identical horizontal acceleration for each pair of shots, across all three courses. The new v2-b fragments regenerate breezy matches. Calm v1 links and default play are unchanged. All 11 Lagoon tests passed, including matching trajectories and scores for mirrored throws. |

## Lagoon Launch rendering and balance

The kingfisher uses the fast stone trajectory, the hornbill uses the heavy iron trajectory and the sunbird bursts on impact. The Planck solver handles side-view collisions and structural damage. Three.js animates the results with original models, a moving perspective camera and a close look at the pig towers. The controls and replay format are shared with an SVG version for devices without WebGL 2. Turn the screen sideways for a landscape view. Full screen requests an orientation lock on supporting devices.

### Starting aim comparison

Each row measures the first shot from a fresh course with each bird, once in calm weather and once with sea breeze. The 18 observations per preset cover all three courses. A hit means at least one pig removed. Points include structural damage and the pig bonus.

| Angle and power | Shots with pig hits | Mean points | Full clears |
| --- | ---: | ---: | ---: |
| 35° at 45% | 17 | 402 | 1 |
| 22° at 65% | 17 | 421 | 4 |
| 30° at 50% | 17 | 400 | 2 |
| 42° at 47% | 17 | 433 | 0 |
| 38° at 42% | 17 | 332 | 2 |
| 31° at 47% | 16 | 335 | 1 |
| 35° at 46% | 18 | 399 | 1 |
| 35° at 44% | 17 | 352 | 0 |

The calm game keeps 35° at 45% as the starting aim. The kingfisher removed one or two pigs in all six course and weather combinations. Scores in Jetty, Arches, Spire order were 323, 402, 523 in calm weather and 239, 359, 464 in breeze. The one missed pig across all birds was a sunbird in breezy Arches. Moving to 46% improved coverage but cleared all three breezy Jetty pigs with the kingfisher. The higher-scoring 42° preset missed the pigs entirely on a calm Jetty kingfisher shot. These samples measure starting aim only.

### Shorter opening aim in sea breeze

Another 189 first shots compared 21 shorter presets across the three breezy courses and three birds. Among these, 39° at 39% is a reasonable skill preset. A kingfisher knocks out a pig on Jetty and Spire and damages the structure on Arches. The opening shot leaves room to improve on all three courses.

| Angle and power | Shots with pig hits out of 9 | Mean points | Full clears | First kingfisher scores on Jetty, Arches, Spire |
| --- | ---: | ---: | ---: | --- |
| 40° at 41% | 6 | 385 | 1 | 246, 193, 323 |
| 39° at 39% | 7 | 330 | 0 | 189, 152, 408 |
| 35° at 38% | 8 | 271 | 0 | 315, 245, 195 |
| 37° at 40% | 9 | 384 | 0 | 217, 373, 457 |

A 35° at 38% preset gives a gentler introduction, with one pig removed by each kingfisher. The final UI opens at 35° and 45% for calm weather and 39° and 39% for sea breeze.


## Eko Circuit

This new game arrived after the original 27-game pass. All 24 simulated races reproduced exactly from their challenge links after the nitro change. Four unsteered runs placed sixth in 56.435–59.515 seconds. A simple steering controller won in 39.608 seconds without nitro and 38.270 seconds with two boosts on straights. Holding nitro previously produced three boosts and finished in 36.899 seconds. The new input rule grants only one boost per press. Holding the button finished in 38.268 seconds. Three deliberate presses at full charge finished in 36.899 seconds. Steering still determined placement when the controller made a correction only once every 12 ticks. This simulation does not establish the difficulty for a new player.

## Local room verification

A staged production build on the local machine used separate authenticated fixtures in Chromium at 375 pixels wide. The 24 other game rooms passed lobby, start and play-screen layout checks. Screenshots were visually reviewed. The lobby Start action used the visible button and follow-up moves used the authenticated room API. The 17 conventional quiz, prompt, paired and turn games reached their results. Brain Bowl, What Would You Do?, Whot!, Which of Us?, Fortress Feud, Postcards for Two and Market Day each passed an opening move or reveal. The 2-Minute Challenge and games played on one device were tested separately by the other reviewers. This staged build preceded final changes to the deck filters. A route harness separately verified that a repeated word, positive number or negative number returns HTTP 409 without writing to the database or using a turn.
