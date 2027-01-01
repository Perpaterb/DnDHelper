# Technical log

One entry per story: what was built and where.

## Overall shape
Files on disk link the DM (terminal) and the web UI. Node, no database, no runtime dependencies for playing. Drawing maps and jigsaws uses Chrome through the Playwright dev dependency.

- `campaigns/`: `active.json`, then per campaign `campaign.json`, `heroes.json`, `scenes/NNN.json`, `turns/NNN.json`, `maps/`, `puzzles/` and `dm/` (secrets and story notes, never served).
- `lib/store.js`: all reading, writing and validation. Used by both the server and the DM command.
- `server.js`: serves three fixed pages, `GET /api/state` and `POST /api/turn`. No login: anyone on the home network can use it.
- Tests: `test/api.test.js` (HTTP and command line), `test/e2e/` (real Chrome), `test/helpers.js`. `scripts/smoke.sh` checks a running copy, and `scripts/story-coverage.js` reports stories without an end-to-end test.

## Review of the stories before building
- US-004 and US-005 both change hearts, which risked subtracting twice. The players' numbers are saved with the turn, the story's changes go on top, and the screen lists them under "Already done for you".
- Some criteria (funny failures, no spoilers in chat) cannot be proven by a test. They live in the DM guide and stay unticked until played.

## US-001: Create a campaign together
`scripts/dm.js new <name>` creates a campaign from JSON. `docs/dm-guide.md` has the kids' questions and the format. `status`, `list` and `use` support resuming.

## US-002: Kid-friendly character sheets
Hero rules in `lib/store.js`, Heroes page in `public/app.js`, print layout in `public/style.css`.

## US-003: Story screen
`public/index.html`, `public/app.js`, `public/style.css`. The page asks for the state every 1.5 seconds and redraws only when it changes (ETag).

## US-004: Submit a turn
Form in `public/app.js`, draft kept in the browser's localStorage. `submitTurn` in `lib/store.js` creates the turn file atomically, so only one turn per scene can exist.

## US-005: Continue the story
`scripts/dm.js status` shows the turn. `scripts/dm.js scene` publishes the next scene and applies heart and item changes, limited to zero and the hero's maximum.

## US-006: Read aloud
In progress.

## US-007: Maps for Tableslayer
`lib/map.js` draws rows of letters plus objects and labels as SVG, and Chrome turns it into a PNG at 80 pixels a square. `lib/maze.js` makes mazes, and `lib/random.js` keeps drawings repeatable. `validateMap` in `lib/store.js` separates secrets from the drawing, so the drawing code never receives them. Commands: `map` and `maze` in `scripts/dm.js`. Uploading to Tableslayer is by hand, as no API is documented.

## US-008: The parent gets to play too
The server can only serve a fixed list of files, and scenes with unknown fields are refused. Secrets live in `campaigns/<name>/dm/`.

## US-009: Everything backed up
`scripts/backup.sh` commits only `campaigns/` and pushes. Tested in `test/e2e/backup.spec.js` against a temporary remote.

## US-010: Printable puzzles
`lib/puzzles.js` makes each puzzle in two halves. The shown half goes to `puzzles/`, the answer to `dm/puzzles/`. Drawn and printed by `public/app.js` and `public/style.css`. A jigsaw's whole picture can be opened by typing its address, as the page needs it to draw the pieces. Command: `puzzle` in `scripts/dm.js`. `jigsaw` in `public/app.js` picks 3 to 5 pieces across, whichever prints biggest, so 25 pieces are still easy to cut out.

## US-011: Food and stink meter
Food is any item starting with "Food:". Goal, total delivered and stink shield live in `campaign.json`. Scenes can deliver food and change the shield (`publishScene` in `lib/store.js`). The meter in `public/app.js` counts the turn being typed. Command: `food` in `scripts/dm.js`.

## US-012: Live table screen
`public/table.html`, `table.js` and `table.css`, served at `/table`. The page asks `GET /api/table` once a second. Positions are kept in `dm/table.json`, so they survive a restart and a change of map. `npm start` now restarts the server when its code changes.

## US-013: Move around the map
`lib/table.js` names squares. `moveHero` in `lib/store.js` finds a walking path and refuses trees, rock and water. Players use `POST /api/move` by dragging, or tapping a cat and then a square. The DM uses `table move` in `scripts/dm.js`, with `--jump` when the story allows swimming or climbing. A lock file makes the server and the DM command take turns. `public/app.js` redraws only the maps when nothing else changed, so typing is not interrupted.

## US-014: Explore in the dark
Maps published with `"hidden": true` start dark. `sight` in `lib/table.js` works out what heroes see, up to 5 squares and not through trees or rock. `lib/png.js` blanks unexplored squares on the server, so neither the table nor the Maps page receives them. Unseen creatures are left out of `/api/table`, and a player's hero stops when a new one comes into view. Downloads of hidden maps contain only what has been explored.

## US-015: Nine lives
`lib/cats.js` holds the cat rules. A hero with `lives` in `heroes.json` is a cat, so other campaigns are unchanged. `submitTurn` and `publishScene` in `lib/store.js` both call `loseLife`, record `lostLives` in the turn or scene, and move the cat to the board's `start`, the square last given to `table show`. Changes to heroes now use the same lock file as the table, because moving onto a box changes hearts. Command: `cats` in `scripts/dm.js`. Shown by `public/app.js`.

## US-016: Boxes and cat naps
Boxes are kept with each board in `dm/table.json`, and `table()` sends only the ones in explored squares. Stopping on one in `moveHero` fills the hearts, squashes it and adds to the hero's `boxesSat`, which tells `public/app.js` to forget hearts typed before the box. Naps are a tick box in the turn. When something changes while someone is typing, `keepTyping` in `public/app.js` puts the cursor and half-typed item back. Drawn by `public/table.js`. Commands: `table box` and `table unbox`.

## US-017: Brainier puzzles
`code` and `logic` in `lib/puzzles.js`, checked by `validatePuzzle` in `lib/store.js`. A paw print has five parts, filled in or not, which gives 31 symbols. `checkLogic` tries every combination and the puzzle is refused unless exactly one fits.

## US-018: Hairballs
`rollHairball` in `lib/cats.js`, called when a turn is sent and when a player moves a cat. Kept by scene number in `dm/hairballs.json`, and the page is told who but not whether it is strange. `DND_HAIRBALLS` (0 to 1) sets the chance for tests. Command: `hairball` in `scripts/dm.js`.

## Review of US-019 to US-021 and US-006 before building
- The chat replaces the turn form, so US-004, US-011, US-015, US-016 and US-018 were reworded and their boxes opened again until the new way is tested.
- US-009 used to promise a backup on every "updated". That clashed with backing up only when asked, so it was replaced.
- One keyboard serves several players, so the DM cannot tell who is speaking. The message box has a picker for the hero, and hero names in the message count too. The characters' timeline depends on this.
- "The DM never shows secrets" cannot be fully proven. What can be: the DM has no way to read or write files itself, and only text addressed to the players is shown. Whether it hints too much is judged by playing.
- A scene used to last one turn. Now many messages share one, so a hairball is rolled for each message with a smaller chance.
- Order: the chat and phases first, because the characters' timeline is made from the chat, and voices last.
