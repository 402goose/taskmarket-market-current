#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
repo=${1:?Usage: scripts/deploy.sh owner/repository}
case "$repo" in
  */*) ;;
  *) printf '%s\n' 'Use an owner/repository target.' >&2; exit 2 ;;
esac
test "$(git branch --show-current)" = main
test -z "$(git status --porcelain)"
if ! gh repo view "$repo" --json visibility --jq .visibility >/dev/null 2>&1; then
  gh repo create "$repo" --public --description "Independent Taskmarket activity dashboard"
fi
test "$(gh repo view "$repo" --json visibility --jq .visibility)" = PUBLIC
remote=$(gh repo view "$repo" --json sshUrl,url --jq .sshUrl)
if [ "$(gh config get git_protocol --host github.com)" = https ]; then
  remote="https://github.com/$repo.git"
fi
git push "$remote" main:main
if ! gh api "repos/$repo/pages" --silent 2>/dev/null; then
  gh api --method POST "repos/$repo/pages" -f build_type=workflow --silent
fi
gh workflow run pages.yml --repo "$repo" --ref main
gh api "repos/$repo/pages" --jq .html_url
