# GameHub release review

## Design panel

Three AI reviewers evaluated the code and rendered screens. They also contributed fixes, so this includes self-review. No external or human jury took part.

| Review | Judgment | Changes and follow-up checks |
| --- | --- | --- |
| Visual design with cosmos_builder | The home illustration and invite flow read clearly. The library took too much space before the first ordinary game. Returning players had to scroll through old rooms. | Reduced promotional space, gave the selected mode stronger contrast, showed small results in one grid and limited recent rooms to three with an expansion control. Open rooms now have a direct link and an empty state. Checked the library and room list at 320, 375 and 1280 pixels. |
| Mobile and keyboard play | Block release of the original Fortress result screen. It could identify the wrong winner or count a cooperative win as a tie. Market Day hid rematch below the closed board. | Separated fortress strength, side outcome and account points. Moved the Market Day board into an expandable review. Rematch moved from about 2650 pixels down to 557 pixels at 375 pixels wide. Tested Whot keyboard focus and all eight Fortress ammunition choices. |
| Rules and catalogue | The decks are distinct. Two-player predictions, unequal turn counts and shared wins needed correction. | Tested predictions against the other player, complete Word Chain cycles, settlement on leaving a final reveal, preserved cooperative streaks and no wins on a scoreless tie. Verified no exact copies of prompt records within each production deck. |
| Lagoon Launch follow-up with cosmos_builder | The controls fit a 320-pixel viewport. The original result highlighted the last shooter even when that player lost. | Highlighted the winner, removed highlights for draws, strengthened the projectile trail and made sending a turn the primary action. Browser checks compare final scores across two sessions and verify the winner and draw highlights. |

## Catalogue decisions

- This earlier review covered 27 distinct titles. See [the follow-up](second-pass.md) for all 28. Of these, 25 have online rooms, 12 have shared-device play and three have a dedicated solo route. Lagoon Launch also supports two devices by link. Counts overlap.
- Whot! has one launch area when featured. Selecting its category or a mode returns it to the grid. A search for a local mechanic only offers the matching mode.
- The retired After Dark listing stays out of setup, administration and new rooms. Its deck remains a deliberate choice inside Truth or Dare. Existing history remains available.
- Mystery Card and Reverse Definition share three answers in their 48-card source decks but no identical clue. One asks players to identify an object or living thing, the other to decode an indirect definition. Their shared-device formats differ. Both remain playable.
- Number Guess, Mental Math and Reverse Definition now explain who earns points. A Riddle Rush question about a band that never plays music now offers only one nonmusical option. These updates match the original seeded text before changing it, preserving administrator edits.

## Lagoon Launch

Two players take three shots each on independent copies of a Lagos lagoon course. Drag on the scene, or set the angle and power and press Launch. Each pig knocked out earns a 100-point bonus on top of damage. Unused birds carry over until the next turn. A clear rebuilds the course for that player.

The shared-device mode supports names. The link mode uses Coral and Teal. After each shot, send the new link to the other player. A short URL fragment stores a course and up to six moves. It includes neither player names nor scores. The receiving browser validates all moves, runs the same physics and rebuilds the score. Links can be reused or branched, so games are casual and unranked. They do not require accounts or a running room service.

With Chromium installed, start a local build and run `node scripts/test-lagoon.mjs`. Set `CHROMIUM_PATH` and `GAMEHUB_URL` for other installations. The test uses two separate guest contexts and sends no invitations.

## Limits

The [game checklist](game-by-game-review.md) separates full matches from individual interactions. Browser measurements and automated accessibility checks do not cover real phone networks, assistive technology, every campaign level or every rule combination. The room checks use isolated players and data. Production checks cover the restored service, catalogue, public journeys and guest gameplay. No production player account was used for the review. Historical wins and streaks were left unchanged.
