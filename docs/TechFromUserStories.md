# Technical log

One entry per story: what was built and where.

## Overall shape
Files on disk link the DM (terminal) and the web UI. No database, no runtime dependencies.

- `campaigns/` (never committed): `active.json`, then per campaign `campaign.json`, `heroes.json`, `scenes/NNN.json`, `turns/NNN.json` and `dm/` (secrets and story notes, never served).
