# GameHub review by game

The reviewed catalogue contains **27 distinct titles**. The 25 online games, 12 pass-and-play games and three solo games overlap. The retired standalone After Dark entry is excluded. Truth or Dare offers its deck choices in one room.

## Room checklist

Each row represents a separate local Chromium run. For each title the host opened the settings page, created a private room, inspected the lobby, added a second test player and started play. The host used the UI. The second player joined through the room API, except for the Whot code entry check. The test confirmed the server returned the selected game and a playing room. It measured setup, lobby and play at 320, 375 and 1280 CSS pixels. There was no horizontal page overflow at those widths.

The table lists the settings exercised or inspected, plus the title-specific gameplay checks. The review used representative combinations. The linked notes give more detail on what changed and where each test stopped.

| Game | Room configuration reviewed | Gameplay verified | Also checked |
| --- | --- | --- | --- |
| Brain Bowl | Naija section, hard ladder, deck limit, timer | Five questions, early answer rejection, private 50/50, double finale, match and leaderboard totals, rematch | Buzzer Duel on one device |
| What Would You Do? | Topic, Read the Room, Hot Seat, length, timer | Three group situations and four Hot Seat situations, hidden choices, rotating seat, reveal, score and rematch | One device |
| Whot! | Single hand, best-of choices, turn clock | Hidden opponent hand, draws from both players, 47 moves to a 1–0 result, two-place podium | Solo bots |
| Which of Us? | Same page, Read my mind, card count | Six cards, private picks, one pass, matched predictions, result and rematch | One device |
| Fortress Feud | Duel, Co-op, Machine difficulty | Locking builds, clock and exit, a shot from each player, stale order rejected in both modes | Solo campaign and quick battle |
| Postcards for Two | Two stops, lead role, untimed play | Wrong lead refused, both writers, private notes until both stamps, lead swap, album and rematch | — |
| Doctor Dash | Mode, difficulty, questions, timer | Medical fact and answer hidden until reveal, correct choice and points | — |
| Riddle Rush | Spotlight, difficulty, questions, 30-second timer | Option order stable across polls, one answer each, reveal | — |
| Emoji Movie Guess | Mode, difficulty, questions, timer | Hint toggle, choice locked during refresh | — |
| Movie Trivia | Mode, difficulty, questions, timer | Private answers and score changes, premature reveal rejected | — |
| Never Have I Ever | Classic and Spotlight, difficulty, prompts | Counts and active-player scoring | — |
| Would You Rather | Two-player minimum, difficulty, prompts | Waiting state for a lone host, unanimous choice bonus, split vote and departures | — |
| Truth or Dare | Vibe, turn count, adult notice | Face-down choices, truth and dare values, skipping, turn transfer | — |
| 2-Minute Challenge | Difficulty, turns, 120-second clock | Completion blocked before start and after reset, skip scores zero, completion scores one | — |
| Memory Match | Animals theme, six pairs | Hidden cards, stale flip rejection, miss timeout, match retains turn | — |
| Number Guess Battle | Round count | Narrowed range and points based on guess count | — |
| Mystery Card | Mode, difficulty, questions, timer | Clue, correct answer and non-colour feedback | One device |
| Reverse Definition | Mode, difficulty, questions, timer | Word selection, score awarded once | One device |
| Mental Math | Mode, difficulty, questions, timer | Four numeric options, reveal and points | Mental Math Duel on one device |
| Know Your Partner | Question count, two players | Private answer before guess, points and role swap | One device |
| Who Remembers It Better? | Question count, two players | Hidden memories, exact match and agreed match | One device |
| Code Crackers | Six digits, code count | Leading zero, repeated digit and duplicate guess checks, undo and reward | One device |
| Rule Discoverer | Rule count | Clue validity, eliminated answers and unique solution | One device |
| Word Association Chain | Turn count, timer | Voter eligibility, private voting, expiry and final-word review | One device |
| Market Day | Fixed ten days, visibility | Move, purchase, trade with acceptance, ten rounds and 14–10 result | — |
| Pocket Paradise | Solo settings, Daily and Practice | Save and reload, undo, 20 plots, SVG postcard and replay | Solo only |

- [Pass-and-play review](pass-play-review.md) covers the original 11 games through results and replay or settings.
- [Release review](release-review.md) covers Lagoon Launch and the design panel’s follow-up checks.
- [Online round review](online-rounds-review.md) covers 18 games with the shared scoreboard, plus seven additional server scenarios.
- [Board and card review](board-games-review.md) covers Whot, Fortress Feud, Market Day and Pocket Paradise.

## Shared screens and rules

- The homepage links to each play mode. Search includes alternate local titles. The library remembers a search and mode after reload. A failed catalogue query leaves the bundled solo routes and pass-and-play list available. A successful query still respects the active list.
- The setup page clears settings that belong to the previous game. It shows player counts, deck or board size, timers and rules. The room list and lobby describe the units used by the game.
- The join screen accepts a code or an invite link. Switching between signup and login retains the destination. The room view clears its cached state after loss of access. A simulated 403 response verified the stale lobby disappeared.
- Timed live play retries an unchanged advance and ignores late responses from earlier views. The match podium has one entry per player. Leaderboard credit is explained separately.
- Two simultaneous rematch requests by the host returned the same room code in the live game checks. The guest could see that code on the previous result screen. A guest request to create the host’s rematch was rejected.

## Verification and limits

Used Node 24, Next.js production builds, headless Chromium, local PostgreSQL and PostgREST with disposable authentication fixtures. Applied the project schema and migrations to that isolated database. Enabled the reviewed catalogue locally and supplemented missing prompt content for Doctor Dash, Riddle Rush, Emoji Movie Guess, Never Have I Ever and 2-Minute Challenge. Production checks used the restored catalogue. The release updated the scoring procedure, three game descriptions and one riddle. No production player or room was created for testing.

The build, TypeScript, lint and all 245 automated tests passed. Automated accessibility checks included the main content of 75 room screens and 55 pass-and-play states. Rechecked the Brain Bowl indicator and the room directory after correcting their accessible label and text contrast. These checks do not establish full accessibility compliance.

Run the repository checks from the project root with the standard local environment configured.

```sh
npm ci
npm run lint
npx tsc --noEmit
npm test
npm run build
```

The public library initially showed an online loading error. After the Supabase project was restored, all 25 online games returned. Real signup and email delivery remain untested. Physical phones, other browsers, every campaign level and all possible settings combinations remain outside the tested scope.
