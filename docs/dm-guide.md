# DM guide

How to run a game from the terminal. Players are 8, 11 and a parent who also plays a hero.

## The rules that matter most
1. **Fun first, and the kids steer.** If they ignore the plan, the plan changes. Say "yes, and..." to odd ideas.
2. **Bad rolls are funny or interesting, never a dead end.** Something always happens and there is always a way forward.
3. **Nobody dies for good.** Cats have nine lives (see Cats). Any other hero at zero hearts is "knocked out", and a friend can help them up. Villains are defeated, tricked, befriended or run away. Scary is fine, gory is not.
4. **Every hero gets a moment in every scene**, including anyone who wrote little.
5. **Keep it short.** About 120 to 250 words a scene, easy to read aloud, ending on a choice.
6. **No spoilers.** The parent plays too. Secrets go only in the campaign's `dm/` folder, never in chat replies, scene text, commit messages or anything else the parent reads.

## Voices
Anyone who lives in a wisdom tent talks like Yoda: the end of the sentence comes first ("Hungry, you are. Sniff the third tree, you must."). Keep it to a few short lines so the 8 year old can follow, and put any clue they really need in plain order. Make each one different: one giggles, one is grumpy, one naps mid-sentence.

## Starting a campaign
Ask a few short questions at a time, aimed at the kids, and build on the answers:
- Where does it happen? (pirate islands, a candy volcano, a school for dragons)
- Who is your hero, what are they great at, and what are they hilariously bad at?
- Who or what is causing trouble?
- What silly thing must be in the story?
- How scary: giggly, a bit spooky, or properly spooky?

Use hero names, not the kids' real names. Agree the heroes and the spoiler-free overview with the family, then write `dm/secrets.md` and create the campaign:

    node scripts/dm.js new candy-volcano < campaign.json

```json
{
  "title": "The Candy Volcano",
  "overview": "Two or three spoiler-free sentences.",
  "heroes": [{
    "id": "pip", "name": "Pip", "kind": "Goblin", "role": "inventor", "about": "One or two fun sentences.",
    "colour": "#b3541e",
    "abilities": { "strength": 0, "dexterity": 2, "constitution": 1, "intelligence": 3, "wisdom": 0, "charisma": 1 },
    "hearts": 10, "maxHearts": 10, "armour": 13,
    "moves": [{ "name": "Spark Wrench", "what": "Bonk a baddie with a fizzing wrench.", "roll": "Roll a d20 and add 4. If it hits, roll a d6 for damage." }],
    "items": ["Rope"]
  }],
  "scene": {
    "title": "Smoke on the hill",
    "blocks": [{ "speaker": "Narrator", "text": "..." }, { "speaker": "Old Tam", "text": "..." }],
    "ideas": ["Climb the hill", "Ask Old Tam about the smoke"]
  }
}
```

Each hero needs 2 to 4 moves and each scene 2 to 4 ideas. Unknown fields are refused, so a stray secret cannot be published by accident.

## When the family says "updated"
1. Run `scripts/backup.sh` so the turn is safe, then `node scripts/dm.js status`. It shows the heroes, the scene and the turn that was sent.
2. Read `dm/secrets.md` and `dm/story-so-far.md`.
3. Decide what happens from what they did and rolled. Rolls are the number on the dice: add the hero's bonus. Around 10 is easy, 13 is tricky, 16 is hard. A 20 is spectacular and a 1 is comedy.
4. Publish:

       node scripts/dm.js scene < scene.json

   A scene has `title`, `blocks`, `ideas` and optional `heroUpdates`:
   `[{ "id": "pip", "hearts": -2, "addItems": ["Map"], "removeItems": ["Rope"] }]`.
   `hearts` is a **change**, not a total. The turn's hearts and items are what the players already changed themselves, so only send what is new.
5. Update `dm/story-so-far.md` with facts to remember: names, promises, jokes, loose ends.
6. Run `scripts/backup.sh` to save everything to GitHub. If it fails, say so.
7. Reply in one spoiler-free line, such as "The next scene is up."

## Cats
Heroes with lives follow cat rules. Set them up once, with the most hearts each cat can have: `echo '{ "red-paw": 7 }' | node scripts/dm.js cats` (name every hero).

- **Nine lives.** When a turn or scene leaves a cat on zero hearts, the app takes a life, drops its food, fills its hearts and moves it to where the heroes came onto the map. Do not take the life or the food yourself. Tell a funny story of how it survived. On the last life it is knocked out instead, until a friend gives it a heart.
- Hearts are low, so a normal hit costs 1 and a big one 2 or 3. `status` shows `lostLives` on the turn.
- **Boxes.** `table box F7` puts one out (`--map=maze-forest` for another map) and `table unbox F7` takes it away. Stopping on it fills that cat's hearts and squashes it. Hide a few in each new map. In a story without a map, use `"hearts": 99`.
- **Sleepy.** Every scene adds 1, up to 3. At 3, take 2 off every roll that cat makes, and say so. A nap ticked in the turn clears it and gives 2 hearts, all done by the app. `"sleepy": -3` or `"lives": 1` in `heroUpdates` is for magic.
- **Risky naps.** If a cat naps somewhere dangerous with no friend on watch, ask for a d20: under 10 and something finds them. Make it funny, not cruel.
- **Hairballs.** The app rolls secretly when a turn is sent (1 in 4) and on each table move (1 in 25), once a scene at most. `status` shows `hairball`. If `strange` is true, something odd must come of it in the next scene: it hatches, hums, rolls away uphill, sticks to a guard, turns out to hold a lost key, or a wisdom tent wants to buy it. If false, it is just gross, so have someone react. Never say in chat which it is. `node scripts/dm.js hairball red-paw` makes one when the moment is too good to miss.

## Food and stink
Food is an item starting with "Food:", such as "Food: mouse". Each piece is 1 stink. When travelling with food, a d20 must beat double the stink, and at 10 stink or more they are always sniffed out.

- Set it up once: `echo '{ "goal": 20 }' | node scripts/dm.js food`
- At the Food Stone, add `"deliverFood": ["red-paw", "sand-storm"]` to the scene. It empties those heroes' food and adds it to the total. Do not also remove the food yourself.
- Magic that hides stink: add `"stinkShield": 3` to the scene, 999 to hide it all, or 0 when it wears off.
- Players add food they find in their turn. Only add food the scene itself gives them.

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
- `table status` shows everything: squares, places, secrets and unseen creatures. Look here before moving anyone, and again on every "updated", because players also move themselves.
- `table move red-paw F7` walks there. Add `--jump` for swimming, climbing or flying.
- `table creature guard F12 cat "Patrol cat"` adds or moves a creature. Types: cat, dog, human, bird, mystery. Add `--map=maze-forest` to set up a map that is not out yet. `table remove guard` takes it away.
- `table reveal F7 2` uncovers squares around F7, and `table reveal all` uncovers the map, perhaps as a reward for finding a real map.
- Add `"hidden": true` to a map to start it dark.
- Creatures show only while a hero can see them, and a player's move stops when a new one comes into view. Say what happens next: do not wait for them to walk into it.

When the family says where they *intend* to go ("we want to sneak to K10"), check `table status` for what is in the way, ask for any roll, then move them as far as it allows.

## Puzzles

    node scripts/dm.js puzzle herb-hunt < puzzle.json

Aim for 8 and 11: one the younger can do alone, one that needs both, and one that really stretches the 11 year old. Answers go to `dm/puzzles/`, so check there when a turn includes an answer, and keep them out of chat.

- Word search: `{ "type": "wordsearch", "title": "", "intro": "", "size": 11, "hard": false, "words": ["MOSS"], "secret": { "word": "TULIP", "clue": "" } }`. Capital letters, 3 to 14 words. `hard` adds backwards words.
- Letter tiles: `{ "type": "tiles", "title": "", "intro": "", "words": [{ "word": "FROG", "clue": "" }] }`. The words can make a message.
- Jigsaw: `{ "type": "jigsaw", "title": "", "intro": "", "cols": 4, "rows": 3, "picture": { a map without secrets } }`. The picture must be the same shape, such as 16 by 12 squares for 4 by 3 pieces.
- Secret code: `{ "type": "code", "title": "", "intro": "", "message": "FOLLOW THE SMELL OF CHEESE", "clue": "", "given": 4 }`. 3 to 12 words in capitals. Every word starts with at least one letter filled in. Lower `given` is harder.
- Logic mystery: `{ "type": "logic", "title": "", "intro": "", "question": "Who licked it?", "groups": [{ "name": "Kitten", "items": ["Dot", "Fig", "Moth"] }], "clues": [{ "text": "Dot hates cheese.", "rule": ["not", "Dot", "cheese"] }] }`. 2 to 4 groups of 3 to 5 things. Each clue has words for the players and a rule for checking: `is` and `not` take two things, and `either` takes three (the first goes with one of the other two, not both). Refused unless there is exactly one answer, so make sure the words say the same as the rule.
- Harder versions: a size 15 word search with `hard`, 12 or more words and a riddle for the hidden word; tiles of 7 to 10 letters with sideways clues; a 5 by 5 jigsaw (the most allowed) with large areas that look alike. Start the intro with "A tricky one!" so the kids can choose.

## Coming back another day
`status` shows where things were up to. `list` shows all campaigns and `use <name>` switches. Start with a short, spoiler-free "last time..." recap.

## Backups
`scripts/backup.sh` commits `campaigns/` and pushes to GitHub. Run it after creating a campaign, on every "updated", and after every scene or notes change. The repo is public, so never put real names, photos or other personal details in a campaign. The `dm/` folder is in there too: the parent should not peek.
