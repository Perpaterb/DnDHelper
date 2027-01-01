# User stories

The source of truth for what DnDHelper is and how far along it is.
Ticked means built and verified. Anything that could not be verified stays unticked, with the reason.

**Who it is for:** one parent and two kids (8 and 11), playing around a table with a built-in screen running Tableslayer.
**What matters most:** fun, and the kids steering the story.

Build order: US-001 to US-005 are the first playable version, then US-007, US-010, US-011, then US-012 to US-014, then US-015 to US-018, then US-006. US-008 and US-009 apply throughout.

## US-001: Create a campaign together
As a family, we want to invent the campaign by chatting with the DM, so that it is our world.
- [x] The DM asks the kids short, fun questions about the world, heroes, villain and silly stuff
- [x] The DM produces a spoiler-free overview and opening scene
- [x] We can stop and resume in a later session

## US-002: Kid-friendly character sheets
As a player, I want a simple character sheet, so that I know what I can do and what to roll.
- [x] Simplified D&D 5e: six abilities, hearts (HP), armour, 2 to 4 special moves, and items
- [x] Each move says in plain words which dice to roll
- [x] Sheets can be viewed on screen and printed on one A4 page each

## US-003: Story screen
As a player, I want to see what is happening, so that I can decide what to do.
- [x] Shows the current scene, who is speaking, and 2 to 4 ideas, plus "or anything you can think of!"
- [x] Updates without a manual refresh
- [x] Past scenes can be reread

## US-004: Submit a turn
As a player, I want to enter what we did and rolled, so that the DM can continue the story.
- [x] Each hero has a box for what they did, dice rolled and the result
- [x] Hearts and items can be adjusted
- [x] Submitting twice does not create two turns
- [x] A half-typed turn survives a refresh

## US-005: Continue the story
As a family, we want to say "updated" and have the story move on.
- [x] The DM uses the submitted actions and rolls
- [ ] Hearts, items and story facts stay consistent between sessions
  - Partial: hearts and items are tested. Story facts rely on the DM's notes, so this needs real play.
- [x] Hearts changed by the story are already applied, and the screen says so, so nobody subtracts twice
- [x] At zero hearts a hero is "knocked out", never killed (cats lose one of nine lives first, see US-015)
- [ ] Bad rolls cause funny or interesting trouble, not a dead end
  - A storytelling rule in the DM guide. Judge it by playing, not by a test.

## US-006: Read aloud
As the parent, I want the computer to read the story, so that I can share the DM job and still play.
- [ ] Play, pause and replay buttons for narration and dialogue
- [ ] Different voices for the narrator and main characters
- [ ] Runs locally on this computer

## US-007: Maps for Tableslayer
As a family, we want our map ideas turned into images for the table.
- [ ] A description, sketch or photo becomes a gridless top-down PNG
  - Partial: maps drawn from a description work. No sketch or photo has been tried yet.
- [x] A player-safe version has no secrets marked on it
- [x] Maps can be downloaded from the web UI

## US-008: The parent gets to play too
As the parent, I want the secrets kept from me, so that I can be surprised as well.
- [x] Villain plans, traps and twists never appear in the web UI
- [ ] The DM keeps spoilers out of chat replies
  - A rule in the DM guide. Judge it by playing. Terminal file edits and the public repo can still show secrets to anyone who looks.

## US-009: Everything backed up
As a family, we want the app, campaigns and progress always saved on GitHub, so that we never lose our story.
- [x] One command saves all campaign files, including the DM's notes, to GitHub
- [x] A failed backup is reported, and the next one catches up
- [ ] It happens on every "updated" and after every scene
  - A step in the DM guide. Needs real play to confirm.

## US-010: Printable puzzles
As the kids, we want real puzzles that belong to the story, so that we can solve them at the table.
- [x] Three kinds: word search, letter tiles and a cut-out jigsaw
- [x] Each puzzle has a Print button and fits on one A4 page
- [x] Answers never appear in the web UI, so the parent can solve them too
- [x] Every puzzle can be solved: each word is in the grid exactly once, and the jigsaw pieces fit together

## US-011: Food and stink meter
As a player, I want to see our food and our stink, so that we can decide whether to push our luck.
- [x] Shows food delivered out of the goal, food being carried, and the stink level
- [x] Says in plain words what to roll when travelling
- [x] Food can be added in the turn form, and the meter changes straight away
- [x] Delivering food at the Food Stone clears it from the sacks and adds it to the total
- [x] Magic items can hide some or all of the stink

## US-012: Live table screen
As a family, we want a full-screen map on the table's screen, so that the game happens in front of us.
- [x] A `/table` page shows only the map, with a full-screen button and no menus
- [x] The map, heroes and creatures change within about 2 seconds, without a refresh
- [x] It picks up where we left off after a restart

## US-013: Move around the map
As a player, I want my cat on the map, so that I can see where everyone is.
- [x] Each hero has a cat token in their own colour
- [x] The DM can move a hero to a named square
- [x] Letters and numbers around the edge make squares easy to name
- [x] Players can move heroes themselves from the table, a phone or a tablet
- [x] Nobody can walk through trees, rock or water unless the story allows it

## US-014: Explore in the dark
As a player, I want the unexplored parts hidden, so that the maze is a surprise.
- [x] Unexplored parts are hidden, and clear as the heroes move
- [x] Enemies, dogs and humans appear only when a hero could see them
- [x] The Maps page hides unexplored parts too, and the hidden parts are not in the picture the browser gets

## US-015: Nine lives
As a cat, I want nine lives, so that danger feels real but is never the end.
- [ ] Each cat starts with nine lives and fewer hearts, shown on the sheet and the turn form
- [ ] At zero hearts a cat loses a life, drops its food and is back with full hearts at the map's safe spot
- [ ] On the last life a cat is knocked out instead, and a friend can rescue it
- [ ] The screen says what happened, so nobody works it out twice
- [ ] Heroes who are not cats keep the old rule

## US-016: Boxes and cat naps
As a cat, I want to sit in boxes and sleep a lot, so that I feel better.
- [ ] Ending a move on a cardboard box fills all hearts, then the box is squashed for good
- [ ] Boxes in unexplored places stay hidden
- [ ] Each scene makes every cat one sleepier, and at 3 the screen says their rolls are 2 less
- [ ] A nap in the turn form clears the sleepiness and gives back 2 hearts
- [ ] A risky nap needs a friend on watch, or a roll
  - A storytelling rule in the DM guide. Judge it by playing, not by a test.

## US-017: Brainier puzzles
As the 11 year old, I want puzzles that really make me think.
- [ ] Secret code: a message in paw-print symbols, with at least one letter given in every word
- [ ] Logic mystery: clues and a grid, refused unless there is exactly one answer
- [ ] Each prints on one A4 page, and answers stay with the DM

## US-018: Hairballs
As a cat, I want hairballs to happen at any moment, because that is what cats do.
- [ ] Sending a turn or moving on the table can set one off, at most once per scene
- [ ] The story page and the table both announce it
- [ ] Some are strange and some are just gross. Only the DM is told which
- [ ] A strange one makes something odd happen in the next scene
  - A storytelling rule in the DM guide. Judge it by playing, not by a test.
