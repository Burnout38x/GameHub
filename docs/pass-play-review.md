# Pass-and-play review

Reviewed the 11 original routes in `src/app/games/local` against `src/lib/local-games/catalog.ts`. Each setup now shows the game cover, rules, player controls, settings and a summary that updates before play. Timed games show the current round and remaining seconds. The five group games use shared score and ranking displays.

| Game | What changed | What was checked |
| --- | --- | --- |
| Brain Bowl: Buzzer Duel | Duplicate names stop the deal. The login link returns to the duel. Keyboard shortcuts ignore held keys and modifiers. Each answer window starts with a fresh clock. Players can end a duel or retry a failed rematch. | Confirmed guest refusal. Played a six-question advanced Naija deck with a local test user. A wrong answer and an expired answer both allowed a steal. Verified the 300–100 result, rematch and exit. |
| Mystery Card | Race and individual turns retain separate lengths. The summary shows the total questions and warns when a filtered pool needs a reshuffle. A two-column answer grid keeps the four choices close together. | Ran a five-question race and replay. Tested wrong-answer lockout, six-player deck sizes and equal turns in individual mode. |
| Word Association Chain | Game length now completes a full cycle for all players. Voting preserves the clock and typed word. The final review hides the inactive input. | Played 15 turns to completion. Tested a four-player cycle, successful and failed challenges, repeats, timeouts and a final-word challenge. |
| Reverse Definition | A new buzz clears the previous miss message. The answer clock appears only during an active attempt. Setup warns when a difficulty will repeat clues. | Played ten clues to completion. Tested expired buzzes, another player answering, all players missing, and the expert deck. |
| Code Crackers | Undo removes one digit. The keypad blocks prohibited repeats and incomplete submissions. A failed game no longer claims a code was solved. | Played a one-round solve and replay. Tested six-digit entry, undo, starter rotation, exhaustion and a tie. |
| Mental Math Duel | Both answer pads and scores remain side by side on phones. Both players see the solution when a puzzle ends. Setup explains penalties and bonuses. | Solved ten puzzles. Tested temporary lockouts, expired puzzles, distinct choices and solutions across every difficulty. |
| Rule Discoverer | Invalid inputs leave the turn intact. Choices stay fixed and every wrong option contradicts visible evidence. Players can revisit clues. | Completed three rounds. Tested all 24 rules, wrong-domain input, reviewing evidence and cleanup of a pending turn. |
| What Would You Do? | The setup shows total situations and warns about repeated topics. The final scoring button announces results. A confirmed exit returns to settings. | Rotated three hot seats, made private selections, marked correct guesses and confirmed tied standings and return to setup. |
| Which of Us? | The setup lists mode and card count. A confirmed exit is available during handoff, selection and reveal. | Played six prediction cards with private handoffs. Passed one card, checked the next player's choices were blank, verified tied predictions and returned to settings. |
| Know Your Partner | The selected categories show the available question count. Invalid counts block the start with guidance. The final guess advances outside the state updater. | Played both roles with five questions each. Checked handoff privacy, reveal modes, accuracy, reducing the count and replay. |
| Who Remembers It Better? | Custom prompts are deduplicated and take priority. Punctuation and emoji differences can no longer produce an automatic match. Private inputs disable autocomplete and autocorrect. | Played five questions and replayed. Tested hidden answers, custom-only draws, ambiguous dates, close spellings, exact matches and disagreement scoring. |

See [the release review](release-review.md) for the twelfth game, Lagoon Launch, and its link mode.

## Verification scope

- Ran the local logic and React flow tests with `TSX_TSCONFIG_PATH=tsconfig.test.json node --import tsx --test tests/local-game*`.
- Inspected each setup and active screen in headless Chromium at 320, 375 and 1366 pixels wide. Checked both dark and light themes and measured horizontal overflow. Checked representative play interactions and reached a result and a replay or settings screen for every game.
- Used a local Next.js server, disposable authentication fixtures and the local Brain Bowl deck route. Some browser scenarios used controlled clocks or fixed draws to exercise scoring and timeout paths. No production users or rooms were changed.
- The review covers these paths in Chromium. Real phone keyboards, other browsers and every combination of names and options remain unverified.
