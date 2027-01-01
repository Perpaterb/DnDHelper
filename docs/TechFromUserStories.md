# Technical log

One entry per story: what was built and where.

## Overall shape
Files on disk link the DM (terminal) and the web UI. Node, no database, no runtime dependencies.

- `campaigns/`: `active.json`, then per campaign `campaign.json`, `heroes.json`, `scenes/NNN.json`, `turns/NNN.json` and `dm/` (secrets and story notes, never served).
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
Not started.

## US-007: Maps for Tableslayer
Not started.

## US-008: The parent gets to play too
The server can only serve a fixed list of files, and scenes with unknown fields are refused. Secrets live in `campaigns/<name>/dm/`.

## US-009: Everything backed up
`scripts/backup.sh` commits only `campaigns/` and pushes. Tested in `test/e2e/backup.spec.js` against a temporary remote.
