#!/usr/bin/env bash
# Commits and pushes the .devcontainer folder that scripts/devcontainers.mjs wrote into each repo.
# Only that folder is committed; anything else changed in a repo is left alone.
set -uo pipefail
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BASE="${HANGAR_BASE:-$HOME/Documents/GitHub}"
LIST="$REPO/build/devcontainers.json"
[ -f "$LIST" ] || { echo "Run: node scripts/devcontainers.mjs first."; exit 1; }

ok=0; failed=()
for r in $(python3 -c "import json;print('\n'.join(json.load(open('$LIST'))['wrote']))"); do
  d="$BASE/$r"
  [ -d "$d/.devcontainer" ] || continue
  (
    cd "$d" || exit 1
    def=$(git symbolic-ref --quiet --short refs/remotes/origin/HEAD 2>/dev/null | sed 's#^origin/##')
    cur=$(git branch --show-current)
    [ -n "$def" ] && [ "$cur" != "$def" ] && { echo "on branch $cur, not $def"; exit 2; }
    git add .devcontainer &&
    git commit -q -m "Add dev container so the app starts in GitHub Codespaces" -- .devcontainer &&
    git push -q
  ) >/tmp/hangar-push.log 2>&1
  if [ $? -eq 0 ]; then ok=$((ok+1)); echo "  pushed  $r"; else failed+=("$r: $(tail -1 /tmp/hangar-push.log)"); echo "  FAILED  $r"; fi
done
echo; echo "Pushed $ok repos."
if [ ${#failed[@]} -gt 0 ]; then echo "Didn't push ${#failed[@]}:"; printf '  %s\n' "${failed[@]}"; fi
