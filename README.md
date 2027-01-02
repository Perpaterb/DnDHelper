# DnDHelper

A family D&D table companion: a live DM to chat with, a story screen, a map for the table, character sheets, puzzles and voices.

    npm install                                      # once
    npm start                                        # then open http://localhost:4242 for the home screen, and /table on the table's screen
    npm run dev                                      # instead of npm start when changing the code: restarts on every change
    npm test && npm run test:e2e                     # tests (end-to-end needs Chrome)
    scripts/smoke.sh --target http://localhost:4242  # check a running copy
    scripts/backup.sh                                # save campaigns and characters to GitHub

The DM needs [Claude Code](https://code.claude.com) installed and logged in. The voices (about 300 MB) and the listening for the Talk button (about 250 MB) download themselves the first time each is used.

See [the DM guide](docs/dm-guide.md) for making campaigns, [the live DM's guide](docs/dm-live.md) for how games are run, and [the user stories](docs/UserStories.md) for progress.
