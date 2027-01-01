# DM guide for the terminal
The game itself is played in the browser, with a live DM who follows `docs/dm-live.md`. **Read that first**: it has the storytelling rules, phases, dice, cats, food and voices. This guide is for the work done from the terminal: making campaigns, maps and puzzles, and fixing things.

The no-spoilers rule applies here too. The parent plays, so secrets go only in the campaign's `dm/` folder, never in chat replies or commit messages.

The live DM reads `dm/secrets.md`, `dm/story-so-far.md`, the maps and the puzzles when it starts. After changing any of them during a game, ask the family to stop and start `npm start`. The DM then sits down again by themselves and reads them.

## Three separate things
- **Characters** (`characters/<id>.json`) belong to the players. Everything but hearts, sleepiness and food goes with them from campaign to campaign.
- **Stories** (`stories/<name>/`) hold an opening scene, maps, puzzles and secrets, and no heroes. Write them for any heroes: "Warriors!", not a list of names.
- **Campaigns** (`campaigns/<name>/`) are a copy of a story, being played by some characters. The copy can change as they play. Everything that happens to a hero happens to the character. Campaigns of the same story share a world: each DM is told who the others' heroes are and the `news` line from their scenes, but they never meet.

`node scripts/dm.js list` shows all three.

### A new character
Ask who they are, what they are great at and what they are hilariously bad at. Use hero names, not the kids' real names. Then `node scripts/dm.js character < character.json` (`--force` replaces one, even in the middle of a campaign):

```json
{
  "id": "pip", "name": "Pip", "kind": "Goblin", "role": "inventor", "about": "One or two fun sentences.",
  "colour": "#b3541e",
  "abilities": { "strength": 0, "dexterity": 2, "constitution": 1, "intelligence": 3, "wisdom": 0, "charisma": 1 },
  "maxHearts": 10, "armour": 13,
  "moves": [{ "name": "Spark Wrench", "what": "Bonk a baddie with a fizzing wrench.", "roll": "Roll a d20 and add 4. If it hits, roll a d6 for damage." }],
  "items": ["Rope"]
}
```

2 to 6 moves. Cats also have `"lives": 9`, and only 5 to 7 hearts.

### A new story
Ask where it happens, who or what is causing trouble, what silly thing must be in it, and how scary: giggly, a bit spooky, or properly spooky. Agree a spoiler-free overview, then `node scripts/dm.js story candy-volcano < story.json`:

```json
{
  "title": "The Candy Volcano",
  "overview": "Two or three spoiler-free sentences.",
  "scene": {
    "title": "Smoke on the hill",
    "blocks": [{ "speaker": "Narrator", "text": "..." }, { "speaker": "Old Tam", "text": "..." }],
    "ideas": ["Climb the hill", "Ask Old Tam about the smoke"]
  },
  "food": { "goal": 20 },
  "secrets": "The private plan, as markdown."
}
```

`food` is optional, for quests about collecting it. Unknown fields are refused, so a stray secret cannot be published by accident. Add maps, puzzles, creatures and boxes with the commands below and `--story=candy-volcano`. Finish with `table show <map> <square> --story=candy-volcano`, which is where every new campaign of it begins. House rules go in the story's `dm/story-so-far.md`.

### A new campaign

    node scripts/dm.js campaign rainy-sunday candy-volcano pip luma --title="Rainy Sunday"

A character can be in one campaign at a time. To try something out, make a character for it.

If others are already playing the story, give the newcomers their own way in with `--opening < opening.json`: `{ "scene": {...}, "secrets": "..." }`. Use the story's own first scene, have the other heroes mentioned by name, then give the new ones their own job. `secrets` is added to the story's for this campaign only. Everyone must be able to play it alone.

### Coming and going
`dm.js join pip` and `dm.js leave pip` change who is in the open campaign. A cat that loses its last life goes to the Hall of Heroes by itself. If that was a mistake, `dm.js revive pip` brings it back on its last life, then `join`.

## Changing things from the terminal
Commands work on the campaign that is open on the home screen. Add `--campaign=<name>` or `--story=<name>` to work on another.
- `node scripts/dm.js status` shows the heroes, the scene, the phase, the characters and the last few messages. The whole chat is in `chat.jsonl`.
- `node scripts/dm.js scene < scene.json` publishes a scene with `title`, `blocks`, `ideas` and optional `heroUpdates`.
- `node scripts/dm.js heroes < changes.json` changes heroes at any time: `[{ "id": "pip", "hearts": -2, "addItems": ["Map"], "removeItems": ["Rope"], "nap": true }]`. `hearts` is a **change**, not a total.
- `echo '{ "red-paw": 7 }' | node scripts/dm.js cats` gives every hero nine lives, with the most hearts each can have.
- `echo '{ "goal": 20 }' | node scripts/dm.js food` sets up the Food Stone.
- `table box F7` puts out a cardboard box, and `table unbox F7` takes it away. Hide a few in each new map.

## Maps

    node scripts/dm.js map home-camp < map.json       # --force replaces a map

```json
{
  "title": "Home camp",
  "rows": ["TTTTTTTT", "T..,,..~", "T..,,.~~", "TTTTTTs~"],
  "objects": [{ "type": "den", "x": 2, "y": 2, "size": 2, "turn": 0 }],
  "labels": [{ "text": "Warriors' Den", "x": 2, "y": 3, "size": 1 }],
  "secrets": [{ "text": "Only the DM sees this", "x": 5, "y": 2 }]
}
```

- One letter is one square: `.` grass, `,` path, `s` sand, `k` cave floor, `#` rock, `~` water, `T` tree, `P` pine. 32 by 18 fills a widescreen table.
- Objects: den, ledge, foodstone, runestone, cave, tent, boat, dock, fire, berries, pond, mushrooms, yarn, crate, log, cross, paw. `x` and `y` are in squares from the top left, and `size` is the width in squares.
- Anything drawn is visible to the players. Put hidden things in `secrets`, which go to `dm/maps/`.
- `node scripts/dm.js maze 31 17 some-seed` prints a maze to use as `rows`. Both numbers must be odd.
- For a sketch or photo, look at it, turn it into rows, and check the PNG before telling the family.

## The table
The table's screen shows `/table`. Everyone names squares by letter and number, such as F7.

- `node scripts/dm.js table show maze-forest B10` puts a map out with the heroes around a square. Without a square they stay where they last were on that map.
- `table status` shows everything: squares, places, secrets and unseen creatures. Look here before moving anyone, because players also move themselves.
- `table move red-paw F7` walks there. Add `--jump` for swimming, climbing or flying.
- `table creature guard F12 cat "Patrol cat"` adds or moves a creature. Types: cat, dog, human, bird, mystery. Add `--map=maze-forest` to set up a map that is not out yet. `table remove guard` takes it away.
- `table reveal F7 2` uncovers squares around F7, and `table reveal all` uncovers the map, perhaps as a reward for finding a real map.
- Add `"hidden": true` to a map to start it dark.
- Creatures show only while a hero can see them, and a player's move stops when a new one comes into view. Say what happens next: do not wait for them to walk into it.

## Puzzles

    node scripts/dm.js puzzle herb-hunt < puzzle.json

Aim for 8 and 11: one the younger can do alone, one that needs both, and one that really stretches the 11 year old. Answers go to `dm/puzzles/`, so check there when a turn includes an answer, and keep them out of chat.

- Word search: `{ "type": "wordsearch", "title": "", "intro": "", "size": 11, "hard": false, "words": ["MOSS"], "secret": { "word": "TULIP", "clue": "" } }`. Capital letters, 3 to 14 words. `hard` adds backwards words.
- Letter tiles: `{ "type": "tiles", "title": "", "intro": "", "words": [{ "word": "FROG", "clue": "" }] }`. The words can make a message.
- Jigsaw: `{ "type": "jigsaw", "title": "", "intro": "", "cols": 4, "rows": 3, "picture": { a map without secrets } }`. The picture must be the same shape, such as 16 by 12 squares for 4 by 3 pieces.
- Secret code: `{ "type": "code", "title": "", "intro": "", "message": "FOLLOW THE SMELL OF CHEESE", "clue": "", "given": 4 }`. 3 to 12 words in capitals. Every word starts with at least one letter filled in. Lower `given` is harder.
- Logic mystery: `{ "type": "logic", "title": "", "intro": "", "question": "Who licked it?", "groups": [{ "name": "Kitten", "items": ["Dot", "Fig", "Moth"] }], "clues": [{ "text": "Dot hates cheese.", "rule": ["not", "Dot", "cheese"] }] }`. 2 to 4 groups of 3 to 5 things. Each clue has words for the players and a rule for checking: `is` and `not` take two things, and `either` takes three (the first goes with one of the other two, not both). Refused unless there is exactly one answer, so make sure the words say the same as the rule.
- Harder versions: a size 15 word search with `hard`, 12 or more words and a riddle for the hidden word; tiles of 7 to 10 letters with sideways clues; a 5 by 5 jigsaw (the most allowed) with large areas that look alike. Start the intro with "A tricky one!" so the kids can choose.

## Backups
`scripts/backup.sh` commits `campaigns/` and `characters/` and pushes to GitHub.
- **Building work** (code, characters, stories, campaigns, maps, puzzles and notes made from the terminal) is backed up every time.
- **The live game's progress** is saved on this computer as it happens, and goes to GitHub only when the family asks for it.

The repo is public, so never put real names, photos or other personal details in a campaign. The `dm/` folder is in there too: the parent should not peek.
