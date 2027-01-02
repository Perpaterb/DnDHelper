# Technical log

One entry per story: what was built and where.

## Overall shape
Files on disk link the live DM, the terminal and the web UI. Node, no database. Playing needs Claude Code, logged in, for the live DM, and `kokoro-js` for the voices. Drawing maps and jigsaws uses Chrome through the Playwright dev dependency.

- `campaigns/`: `active.json`, then per campaign `campaign.json`, `heroes.json`, `scenes/NNN.json`, `chat.jsonl` (one message a line), `characters.json`, `play.json` (phase, turn order and dice wanted), `maps/`, `puzzles/` and `dm/` (secrets and story notes, never served).
- `lib/store.js`: all reading, writing and validation. Used by both the server and the DM command.
- `server.js`: serves a fixed list of pages, `/api/state`, `/api/chat`, `/api/table` and a few actions. No login: anyone on the home network can use it, including talking to the DM, which counts towards the plan's limits.
- Tests: `test/api.test.js` and `test/chat.test.js` (HTTP, command line and the DM's tools), `test/e2e/` (real Chrome), `test/helpers.js`. `test/fake-claude.js` stands in for Claude Code but uses the real tools, and `test/fake-voice-worker.js` for the speech engine. `scripts/smoke.sh` checks a running copy, and `scripts/story-coverage.js` reports stories without an end-to-end test.

## Review of the stories before building
- US-004 and US-005 both change hearts, which risked subtracting twice. The players' numbers are saved with the turn, the story's changes go on top, and the screen lists them under "Already done for you".
- Some criteria (funny failures, no spoilers in chat) cannot be proven by a test. They live in the DM guide and stay unticked until played.

## US-001: Create a campaign together
`scripts/dm.js new <name>` creates a campaign from JSON. `docs/dm-guide.md` has the kids' questions and the format. `status`, `list` and `use` support resuming.

## US-002: Kid-friendly character sheets
Hero rules in `lib/store.js`, Heroes page in `public/app.js`, print layout in `public/style.css`.

## US-003: Story screen
`public/index.html`, `public/app.js`, `public/style.css`. The page asks for the state every 1.5 seconds and redraws only when it changes (ETag).

## US-004: Say what we do
The message box in `public/chat.js`, kept in localStorage until sent. `playersSay` in `lib/store.js` checks it, ignores a repeat with the same id, and saves it before the DM hears it. The turn form and its files are gone.

## US-005: Continue the story
The DM's `heroes` tool (`changeHeroes` in `lib/store.js`) changes hearts, items and naps at any time, and `scene` publishes a new scene. `changeLines` in `lib/talk.js` puts what changed in words, for the chat and the scene. `dm.js heroes` does the same from the terminal.

## US-006: Read aloud
`lib/voice-worker.js` makes the speech with Kokoro, in its own process so the page never waits for it. The voices were downloaded once to `.voices/` (about 300 MB, not in git). `lib/voice.js` queues, cancels and remembers recent lines. `public/speak.js` has the speaker buttons and sends a sentence or two at a time, so the first words come quickly. `POST /api/speak` only speaks for names in the Characters tab, so players have no voice. Voices are listed in `lib/voices.js`. `introduce` in `public/speak.js` adds the narrator's "Burr asks:" before a character, choosing asks, shouts, replies or says from the words. It is skipped when the same character carries on, or the narrator has just said who is talking. Two sounds are made ahead, so a short introduction leaves no gap.

## US-007: Maps for Tableslayer
`lib/map.js` draws rows of letters plus objects and labels as SVG, and Chrome turns it into a PNG at 80 pixels a square. `lib/maze.js` makes mazes, and `lib/random.js` keeps drawings repeatable. `validateMap` in `lib/store.js` separates secrets from the drawing, so the drawing code never receives them. Commands: `map` and `maze` in `scripts/dm.js`. Uploading to Tableslayer is by hand, as no API is documented.

## US-008: The parent gets to play too
The server can only serve a fixed list of files, and scenes with unknown fields are refused. Secrets live in `campaigns/<name>/dm/`.

## US-009: Everything backed up
`scripts/backup.sh` commits only `campaigns/` and `characters/` and pushes. The live DM has no way to back up.

## US-010: Printable puzzles
`lib/puzzles.js` makes each puzzle in two halves. The shown half goes to `puzzles/`, the answer to `dm/puzzles/`. Drawn and printed by `public/app.js` and `public/style.css`. A jigsaw's whole picture can be opened by typing its address, as the page needs it to draw the pieces. Command: `puzzle` in `scripts/dm.js`. In `public/app.js`, `jigsaw` draws the mixed-up pieces for the screen and `wholeJigsaw` the finished picture for paper, with lines that run from edge to edge. Both use `jigsawSide`, so they match. The saved puzzle only says which way each side bends, so changing the drawing changes every puzzle.

## US-011: Food and stink meter
Food is any item starting with "Food:". Goal, total delivered and stink shield live in `campaign.json`. Scenes can deliver food and change the shield (`publishScene` in `lib/store.js`). The meter is in `public/app.js`. Command: `food` in `scripts/dm.js`.

## US-012: Live table screen
`public/table.html`, `table.js` and `table.css`, served at `/table`. The page asks `GET /api/table` once a second. Positions are kept in `dm/table.json`, so they survive a restart and a change of map. `npm start` now restarts the server when its code changes.

## US-013: Move around the map
`lib/table.js` names squares. `moveHero` in `lib/store.js` finds a walking path and refuses trees, rock and water. Players use `POST /api/move` by dragging, or tapping a cat and then a square. The DM uses `table move` in `scripts/dm.js`, with `--jump` when the story allows swimming or climbing. A lock file makes the server and the DM command take turns. `public/app.js` redraws only the maps when nothing else changed, so typing is not interrupted.

## US-014: Explore in the dark
Maps published with `"hidden": true` start dark. `sight` in `lib/table.js` works out what heroes see, up to 5 squares and not through trees or rock. `lib/png.js` blanks unexplored squares on the server, so neither the table nor the Maps page receives them. Unseen creatures are left out of `/api/table`, and a player's hero stops when a new one comes into view. Downloads of hidden maps contain only what has been explored.

## US-015: Nine lives
`lib/cats.js` holds the cat rules. A hero with `lives` in `heroes.json` is a cat, so other campaigns are unchanged. `changeHeroes` and `publishScene` in `lib/store.js` both call `loseLife`, say so in the chat or scene, and move the cat to the board's `start`, the square last given to `table show`. Changes to heroes now use the same lock file as the table, because moving onto a box changes hearts. Command: `cats` in `scripts/dm.js`. Shown by `public/app.js`.

## US-016: Boxes and cat naps
Boxes are kept with each board in `dm/table.json`, and `table()` sends only the ones in explored squares. Stopping on one in `moveHero` fills the hearts, squashes it and adds to the hero's `boxesSat`. Naps are a change to a hero, made by the DM. Drawn by `public/table.js`. Commands: `table box` and `table unbox`.

## US-017: Brainier puzzles
`code` and `logic` in `lib/puzzles.js`, checked by `validatePuzzle` in `lib/store.js`. A paw print has five parts, filled in or not, which gives 31 symbols. `checkLogic` tries every combination and the puzzle is refused unless exactly one fits.

## US-018: Hairballs
`rollHairball` in `lib/cats.js`, called for each message (1 in 20) and each move a player makes (1 in 25). Kept by scene number in `dm/hairballs.json`, and the page is told who but not whether it is strange. `DND_HAIRBALLS` (0 to 1) sets the chance for tests. Command: `hairball` in `scripts/dm.js`.

## Review of US-019 to US-021 and US-006 before building
- The chat replaces the turn form, so US-004, US-011, US-015, US-016 and US-018 were reworded and their boxes opened again until the new way is tested.
- US-009 used to promise a backup on every "updated". That clashed with backing up only when asked, so it was replaced.
- One keyboard serves several players, so the DM cannot tell who is speaking. The message box has a picker for the hero, and hero names in the message count too. The characters' timeline depends on this.
- "The DM never shows secrets" cannot be fully proven. What can be: the DM has no way to read or write files itself, and only text addressed to the players is shown. Whether it hints too much is judged by playing.
- A scene used to last one turn. Now many messages share one, so a hairball is rolled for each message with a smaller chance.
- Order: the chat and phases first, because the characters' timeline is made from the chat, and voices last.

## US-019: Chat with the DM
- `lib/dm-session.js` keeps one Claude Code process running without its usual tools, settings or memory. It streams what is written, saves each finished piece, and reports why it stopped.
- `lib/dm-brief.js` tells it everything at the start (`docs/dm-live.md`, the secrets, notes, maps, puzzle answers and recent chat) and how things stand with every message. Nothing depends on the process surviving, so a restart picks up where things were.
- `scripts/dm-tools.js` is all it can do: ten game tools over MCP, using the same rules in `lib/store.js`.
- `lib/talk.js` shows only words after a name tag such as `[Narrator]`, so the DM's own thoughts are dropped.
- `public/chat.js` is the panel, `public/ui.js` the shared helpers. A new campaign is talked through in `campaigns/planning/` until the DM creates it.
- Checked with the real DM: it reported only the ten game tools, refused to print its plan, and made a new campaign.

## US-020: Phases
`play.json`, written by `setPhase` and `askRolls` in `lib/store.js`. A fight must include every hero who is standing. The tags and dice boxes are in `public/chat.js`, and `docs/dm-live.md` says how each phase is run.

## US-021: Characters tab
`characters.json`, in the order people were met. `dmSays` and `publishScene` add anyone who speaks for the first time, and the `character` tool adds what the heroes learn. The DM cannot change the voice of someone already met. `timeline` in `public/app.js` builds each history from the scenes and the chat: their own words, the telling next to them or naming them, and what the players said first.

## Review of US-022 to US-025 before building
- US-005 and US-015 said nobody is ever lost for good. That clashed with the new permanent last life, so both were reworded. Heroes who are not cats keep the old rule.
- "A clear warning first" cannot be proven by a test. What can be: the app refuses to take a last life until the DM says the warning was given, and a mistake can be undone from the terminal.
- Two real campaigns changing one character would muddle it, so a character can only be in one. Test campaigns work on a copy.
- Hearts, sleepiness and food belong to the campaign. Everything else belongs to the character.
- A story is laid out exactly like a campaign without heroes, so one set of map, puzzle and table commands works for both.
- Planning a new campaign in the browser is removed, as the terminal does it now.
- Characters needed a way to grow, which did not exist, so the DM gets tools for that and for the diary.

## US-022: Home screen
`/` is now the home screen and the game moved to `/play`. `GET /api/home` lists campaigns and characters, and `POST /api/open` opens a campaign and stops a DM running another. The DM's tools are tied to the campaign it was started for, so a late change cannot land in the wrong one. The browser's new campaign button and planning mode were removed.
Files: `public/home.html`, `public/home.js`, `public/ui.js`, `public/index.html`, `public/app.js`, `public/chat.js`, `public/style.css`, `server.js`, `lib/dm-session.js`, `lib/dm-brief.js`, `scripts/dm-tools.js`, `scripts/smoke.sh`.

## US-023: Characters of our own (and the last life in US-015)
`characters/<id>.json` holds everything but hearts, sleepiness and food. A campaign keeps working copies in `heroes.json`, and real campaigns write changes through to the character. Where someone is playing is worked out from the campaigns, not stored. New DM tools `grow` and `diary`; new terminal commands `character`, `join`, `leave` and `revive`. Losing a last life is refused without a `farewell`, then the cat leaves the campaign and is marked retired. One lock covers all campaigns, as they share characters. Sheets print moves in two columns and items in three, to stay on one page.
Files: `lib/library.js`, `lib/store.js`, `lib/cats.js`, `lib/talk.js`, `scripts/backup.sh`, `scripts/dm.js`, `scripts/dm-tools.js`, `public/sheet.js`, `docs/dm-live.md`, `docs/dm-guide.md`.

## US-024: Replayable stories
`stories/<name>/` is laid out like a campaign with no heroes. `dm.js story` makes one, `--story=<name>` points map, puzzle and table commands at it, and `dm.js campaign` copies it with boards, boxes and darkness reset.
Files: `lib/store.js`, `scripts/dm.js`, `stories/great-food-quest/`, `test/shelf.test.js`.

## US-025: Our first two campaigns
The Great Food Quest was split into a story, characters and a campaign. The story's opening names nobody, and each campaign's own copy does. `testys-secret-mission` replaced an earlier test campaign, and the whole idea of test campaigns was removed from the engine.
Files: `campaigns/`, `characters/`, `stories/`, `test/shelf.test.js`, `test/e2e/game.spec.js`.

## Review of US-026 before building
- US-022, US-023 and US-025 described test campaigns, and US-009 and US-019 described buttons that are gone. All were reworded.
- Only one campaign runs at a time, so news cannot change during a game. The DM needs it only when it sits down.
- News could spoil a puzzle for whoever is behind. A program cannot judge that, so it is a rule for the DM, and the news is a line written for the purpose, never private notes.
- With no Continue button, a DM who cannot start must not be asked again and again. The page tries once, then says why and offers a button.

## US-026: One world, many campaigns
`neighbours()` in `lib/store.js` finds other campaigns of the same story, with their heroes and the last 8 lines of news. `lib/dm-brief.js` puts that in the DM's briefing, and `docs/dm-live.md` says how to use it. `scene` takes `news`, which the page is never sent. The `character` tool refuses heroes from other campaigns. `dm.js campaign ... --opening` gives a campaign its own first scene and extra secrets.
`POST /api/open` now starts the DM, and `public/chat.js` starts one if the page finds none, such as after a restart. `lib/backup.js` and its button were removed.
Files: `lib/store.js`, `lib/dm-brief.js`, `server.js`, `scripts/dm.js`, `scripts/dm-tools.js`, `scripts/smoke.sh`, `public/index.html`, `public/chat.js`, `public/home.js`, `public/app.js`, `public/style.css`, `docs/dm-live.md`, `docs/dm-guide.md`, `test/shelf.test.js`, `test/e2e/game.spec.js`.

## US-027: A game that stays up (and the quiet moment in US-006)
`ask` in `public/ui.js` is `fetch` with a 6 second limit, and every poll and post uses it. Before, one lost request stopped a page asking for good, as the next poll waits for the last. Speech has no limit, because the first use downloads the voices.
`npm start` now runs `scripts/start.js`, which restarts the server when it stops by itself and gives up after 5 quick failures. `npm run dev` is the old way, which restarts on code changes but stays down after a crash. Docker was considered and left out: it would not help the network, and the DM needs this computer's Claude Code login.
`withLeadIn` in `lib/voice.js` builds 1.2 seconds of inaudible hiss into the front of every sound file, and the `X-Lead-In` header says how many bytes it is. `public/speak.js` cuts it out of a sound that follows straight after another, so there are no long gaps between sentences.
Files: `public/ui.js`, `public/app.js`, `public/chat.js`, `public/home.js`, `public/table.js`, `public/speak.js`, `lib/voice.js`, `server.js`, `scripts/start.js`, `package.json`, `README.md`, `test/start.test.js`, `test/e2e/game.spec.js`.

## US-028: Talk instead of type
`public/talk.js` records with the browser, turns the sound into 16 kHz samples and posts them to `/api/listen`. `lib/listen.js` ignores silence and puts names right, and `lib/listen-worker.js` runs Whisper (small.en, about 250 MB in `.voices/`) in its own process. `lib/helper.js` is the part shared with the voices: one program, a queue, and a restart if it dies.
Browsers only lend the microphone to secure pages, and the game is plain http on the home network. Rather than certificates and their warnings, each browser is told once to trust our address, with the flag `unsafely-treat-insecure-origin-as-secure`. The page explains how. If this computer's address changes, it has to be done again.
Files: `public/talk.js`, `public/chat.js`, `public/style.css`, `server.js`, `lib/helper.js`, `lib/listen.js`, `lib/listen-worker.js`, `lib/voice.js`, `lib/voice-worker.js`, `scripts/smoke.sh`, `test/fake-listen-worker.js`, `test/talk.test.js`, `test/e2e/talk.spec.js`.

## US-029: All the dice, for everyone
The boxes already took any dice, but the DM's guide only spoke of the d20, and told the DM to choose creatures' results. The new `roll` tool uses `crypto.randomInt`, writes each roll in the chat and tells the DM about 20s and 1s. `docs/dm-live.md` now covers damage dice, creatures' hearts, criticals and when to use the other dice. Creatures never take more than 3 hearts at once, as cats have few.
Files: `lib/store.js`, `lib/talk.js`, `scripts/dm-tools.js`, `docs/dm-live.md`, `test/talk.test.js`, `test/e2e/talk.spec.js`.
