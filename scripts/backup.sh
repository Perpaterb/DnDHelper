#!/usr/bin/env bash
# Saves all campaign progress to GitHub. Safe to run as often as you like.
set -euo pipefail
cd "$(dirname "$0")/.."

# What the game changes as it is played. Only these, so half-finished work elsewhere is never swept in.
saved=()
for folder in campaigns characters; do
  if [[ -e $folder || -n $(git ls-files -- "$folder") ]]; then saved+=("$folder"); fi
done
if [[ -n $(git status --porcelain -- "${saved[@]}") ]]; then
  git add -A -- "${saved[@]}"
  git commit -q -m "Save campaign progress" -- "${saved[@]}"
fi
# Push even with nothing new, in case an earlier push failed.
git push -q origin HEAD
echo "Backed up to GitHub"
