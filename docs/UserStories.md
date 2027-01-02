# User stories

The source of truth for what DnDHelper is and how far along it is.
Ticked means built and verified. Anything that could not be verified stays unticked, with the reason.

**Who it is for:** one parent and two kids (8 and 11), playing around a table with a built-in screen running Tableslayer.
**What matters most:** fun, and the kids steering the story.

Build order: US-001 to US-005 are the first playable version, then US-007, US-010, US-011, then US-012 to US-014, then US-015 to US-018, then US-019, US-020, US-021 and US-006, then US-022 to US-025, then US-026. US-008 and US-009 apply throughout.

## US-001: Create a campaign together
As a family, we want to invent the campaign by chatting with the DM, so that it is our world.
- [x] The DM asks the kids short, fun questions about the world, heroes, villain and silly stuff
- [x] The DM produces a spoiler-free overview and opening scene
- [x] We can stop and resume in a later session

## US-002: Kid-friendly character sheets
As a player, I want a simple character sheet, so that I know what I can do and what to roll.
- [x] Simplified D&D 5e: six abilities, hearts (HP), armour, 2 to 6 special moves, and items
- [x] Each move says in plain words which dice to roll
- [x] Sheets can be viewed on screen and printed on one A4 page each

## US-003: Story screen
As a player, I want to see what is happening, so that I can decide what to do.
- [x] Shows the current scene, who is speaking, and 2 to 4 ideas, plus "or anything you can think of!"
- [x] Updates without a manual refresh
- [x] Past scenes can be reread

## US-004: Say what we do
As a player, I want to say what we do and what we rolled, so that the DM can continue the story.
This was a form with boxes for each hero. The chat in US-019 replaced it.
- [x] One box for what anyone does, in any words
- [x] Say who is acting, or that it is everyone
- [x] Sending twice does not say it twice
- [x] A half-typed message survives a refresh

## US-005: Continue the story
As a family, we want the story to move on from what we say and roll.
- [x] The DM uses what we said and rolled
- [ ] Hearts, items and story facts stay consistent between sessions
  - Partial: hearts and items are tested. Story facts rely on the DM's notes, so this needs real play.
- [x] Hearts changed by the story are already applied, and the screen says so, so nobody subtracts twice
- [x] At zero hearts a hero is "knocked out", and a friend can help them up (cats lose a life instead, see US-015)
- [ ] Bad rolls cause funny or interesting trouble, not a dead end
  - A storytelling rule in the DM guide. Judge it by playing, not by a test.

## US-006: Read aloud
As the parent, I want the computer to read the story, so that I can share the DM job and still play.
- [x] A speaker button on each DM message, scene part, character and puzzle clue, which also stops it
- [x] The narrator and each character speak in their own voice
- [x] Players have no speaker button, because players voice themselves
- [x] Nothing reads itself out. Someone has to press the button
- [x] Runs on this computer, without the internet once set up
- [x] The narrator says who is about to talk ("Burr asks:"), unless it is already clear. It is only heard, not written
- [x] A quiet moment goes before the first words, so a speaker that has dozed off has time to wake
  - 1.2 seconds. Whether that is long enough for our own speakers needs a listen.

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
Building work is always backed up. Game progress made by the live DM is backed up when the family asks.
- [x] One command saves all campaign files, including the DM's notes, to GitHub
- [x] A failed backup is reported, and the next one catches up
- [x] Everything said and changed in a game is saved on this computer straight away
There was a "Back up now" button on the page. It was removed, as asking in the terminal is enough.

## US-010: Printable puzzles
As the kids, we want real puzzles that belong to the story, so that we can solve them at the table.
- [x] Three kinds: word search, letter tiles and a cut-out jigsaw
- [x] Each puzzle has a Print button and fits on one A4 page
- [x] Answers never appear in the web UI, so the parent can solve them too
  - Except a jigsaw's printout, which whoever cuts it out will see
- [x] Every puzzle can be solved: each word is in the grid exactly once, and the jigsaw pieces fit together
- [x] A jigsaw prints as the finished picture, with gentle wavy lines to cut along and no knobs. On screen the pieces stay mixed up

## US-011: Food and stink meter
As a player, I want to see our food and our stink, so that we can decide whether to push our luck.
- [x] Shows food delivered out of the goal, food being carried, and the stink level
- [x] Says in plain words what to roll when travelling
- [x] Food found in the story goes in the sack, and the meter changes straight away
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
As a cat, I want nine lives, so that danger feels real but there are plenty of second chances.
- [x] Each cat starts with nine lives and fewer hearts, shown on the sheet and the story page
- [x] At zero hearts a cat loses a life, drops its food and is back with full hearts at the map's safe spot
- [x] Lives lost stay lost from one campaign to the next, and earning one back is rare
  - How rare is a rule in the DM guide. The rest is tested.
- [x] A cat that loses its last life retires to the Hall of Heroes, with its diary, and can't be played again
- [x] The app refuses to take a last life unless the DM says the players were clearly warned and chose it anyway
- [x] The screen says what happened, so nobody works it out twice
- [x] Heroes who are not cats keep the old rule

## US-016: Boxes and cat naps
As a cat, I want to sit in boxes and sleep a lot, so that I feel better.
- [x] Ending a move on a cardboard box fills all hearts, then the box is squashed for good
- [x] Boxes in unexplored places stay hidden
- [x] Each scene makes every cat one sleepier, and at 3 the screen says their rolls are 2 less
- [x] A nap clears the sleepiness and gives back 2 hearts
- [ ] A risky nap needs a friend on watch, or a roll
  - A storytelling rule in the DM guide. Judge it by playing, not by a test.

## US-017: Brainier puzzles
As the 11 year old, I want puzzles that really make me think.
- [x] Secret code: a message in paw-print symbols, with at least one letter given in every word
- [x] Logic mystery: clues and a grid, refused unless there is exactly one answer
- [x] Each prints on one A4 page, and answers stay with the DM

## US-018: Hairballs
As a cat, I want hairballs to happen at any moment, because that is what cats do.
- [x] Sending a message or moving on the table can set one off, at most once per scene
- [x] The story page and the table both announce it
- [x] Some are strange and some are just gross. Only the DM is told which
- [ ] A strange one makes something odd happen in the next scene
  - A storytelling rule in the DM guide. Judge it by playing, not by a test.

## US-019: Chat with the DM
As a family, we want to talk with the DM in the browser, so that the game feels like a conversation.
- [x] Opening a campaign goes straight into the live game, and the DM sits down by themselves (new ones are made in the terminal, see US-022)
- [x] The DM knows the story so far, its secret notes, the heroes and the map before it speaks
- [x] The scene is on the left and the chat on the right
- [x] Replies appear as they are written, and the scene, heroes and table update by themselves
- [x] The chat survives a refresh or a restart
- [x] If the DM stops, the page says why and how to carry on, and nothing typed is lost
- [x] The DM can change only the game, never other files, and cannot run programs
- [x] Anything the DM writes that is not addressed to the players is never shown

## US-020: Phases
As a player, I want the DM to run a fight differently from a wander, so that everyone gets a proper go.
- [x] Four phases: at home, exploring, talking and fight, with the current one always showing
- [x] In a fight the turn order and whose turn it is always show
- [x] The DM asks for a dice roll by name, the page shows a box for the number, and impossible numbers are refused
- [ ] A cat's turn is finished completely before the next one starts
  - A storytelling rule in the DM guide. Judge it by playing, not by a test.
- [ ] When exploring or at home the DM asks the whole party
  - As above.

## US-021: Characters tab
As a player, I want to look up everyone we have met, so that I remember who they are and what they said.
- [x] The narrator is listed first, then everyone we have met, in the order we met them
- [x] Someone new is added by themselves, the first time they speak
- [ ] Each shows only what the heroes have found out
  - The DM is told to, and only what it writes there is shown. Judge it by playing.
- [x] Each has a voice that can be changed, and says "Hello" when it is
- [x] Each has a drop-down timeline of every conversation: when, with which hero, what the players said and what was said back
- [x] In the timeline, information is read in the narrator's voice and speech in the character's own

## US-022: Home screen
As the parent, I want one place to see every campaign and character, so that I can run many different games.
- [x] Opens with two tabs, Campaigns and Characters
- [x] Each campaign shows its story and its characters
- [x] Opening a campaign shows the game, with a button back to home at the top right
- [x] The table and every other open screen change to the campaign being played
- [x] Opening another campaign pauses the one being played and keeps its place
- [x] A note says Andrew needs to talk to Claude in the terminal to create new campaigns, stories or characters

## US-023: Characters of our own
As a player, I want my character to be mine, so that they grow over many adventures.
- [x] The home screen lists every character, with their sheet, treasures and diary, and where they are playing
- [x] They can gain moves, better abilities and more hearts, and keep treasures
- [x] Everything that happens in a campaign stays with the character
- [x] A character can join a campaign for a day, and leave with what they earned
- [x] A character is in one campaign at a time
- [x] Inside a campaign, the Characters tab shows only those involved: our heroes first, then the people we have met

## US-024: Replayable stories
As the parent, I want stories kept apart from campaigns, so that they can be played again by other characters.
- [x] A story holds its maps, puzzles, secrets and opening scene, and no characters
- [x] Any characters can play a story, as many times as we like
- [x] Playing it never changes the original

## US-025: Our first two campaigns
As the parent, I want a campaign to try things in and a real game for all of us.
- [x] "The Great Food Quest" has all three cats, starting fresh
- [x] "Testy's Secret Mission" has Testy McScratching, and works like any other campaign
- [x] Testy hears the same speech as the three cats, then gets a private mission

## US-026: One world, many campaigns
As a player, I want the world to move around us, so that other heroes playing the same story feel real.
- [x] The DM knows which campaign it is running, which others are playing the same story, and who their heroes are
- [x] Each new scene leaves a line of news, which the DMs of the other campaigns hear
- [x] Campaigns never change each other's hearts, food, maps, puzzles or people
- [x] Newcomers to a story can have an opening and a mission of their own
- [ ] The heroes of different campaigns never meet, and news never spoils anything
  - A storytelling rule in the DM guide. It held in a trial with the real DM, but judge it by playing.

## US-027: A game that stays up
As a player, I want the game to keep going when the Wi-Fi hiccups, so that we do not have to stop and restart it.
- [x] A request that goes missing is given up after 6 seconds and asked again, on every screen
- [x] If the server crashes it starts again by itself, and the DM picks up where the story was
- [x] Changing the game's code does not restart a game being played with `npm start`
- [ ] A whole session goes by without anyone restarting the game
  - Judge it by playing. The story computer is on both cable and Wi-Fi, and its Wi-Fi keeps dropping, so use the cable address.

## US-028: Talk instead of type
As a player, I want to say what my cat does, so that I do not have to type it.
- [x] A microphone button beside Send: press to start, press again to stop
- [x] The words go in the box after anything already typed, to be fixed, and nothing is sent until Send is pressed
- [x] It stops any reading aloud first, so it does not hear the narrator
- [x] Speech is turned into text on this computer, and the recording is not kept
- [x] Names from the game are spelled our way, if they have six letters or more
- [x] If the browser will not lend the microphone, the page says how to fix it, once for each browser
- [ ] It understands the kids
  - Judge it by playing. It was tried with computer voices only.

## US-029: All the dice, for everyone
As a player, I want to use all my dice, and for enemies to roll theirs, so that fights are fair and surprising.
- [x] The DM can ask for a d4, d6, d8, d10, d12, d20 or d100, several at once
- [x] The DM rolls real random dice for creatures, and the players see each roll in the chat
- [x] A 20 is a critical hit and a 1 a critical fail, for creatures as well as heroes
- [x] The DM cannot roll for a hero
- [x] A roll that would give something away can be kept secret
- [ ] The DM uses a good mix of dice, and sticks to what its own dice say
  - Its guide says to. Judge it by playing.
