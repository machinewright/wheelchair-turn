#!/usr/bin/env bash
# Publish to GitHub Pages (machinewright/wheelchair-turn): create the repo if missing, push main, enable Pages.
# The files are generated from drive-in (scripts/build-wheelchair.sh there); tests must pass first.
set -euo pipefail
cd "$(dirname "$0")/.."
OWNER=machinewright; REPO=wheelchair-turn
[ -z "$(git status --porcelain)" ] || { echo "uncommitted changes; commit first" >&2; exit 1; }
source ~/.nvm/nvm.sh >/dev/null 2>&1 || true
node test-mobility.js >/dev/null || { echo "tests fail" >&2; exit 1; }
if ! gh repo view "$OWNER/$REPO" >/dev/null 2>&1; then
  gh repo create "$OWNER/$REPO" --public --description "Will my wheelchair or mobility scooter get through? Enter your chair or scooter and your hallway and doorway, and see whether it can turn into the room, and how." \
    --homepage "https://$OWNER.github.io/$REPO/" --disable-wiki
fi
git push "https://github.com/$OWNER/$REPO.git" HEAD:main
gh api -X POST "repos/$OWNER/$REPO/pages" -f 'source[branch]=main' -f 'source[path]=/' >/dev/null 2>&1 || echo "(pages already enabled)"
echo "https://$OWNER.github.io/$REPO/"
