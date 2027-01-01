#!/usr/bin/env bash
# Saves all campaign progress to GitHub. Safe to run as often as you like.
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ -n $(git status --porcelain -- campaigns) ]]; then
  git add -A -- campaigns
  # Only campaigns, so half-finished work elsewhere is never swept in.
  git commit -q -m "Save campaign progress" -- campaigns
fi
# Push even with nothing new, in case an earlier push failed.
git push -q origin HEAD
echo "Backed up to GitHub"
