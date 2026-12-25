#!/bin/bash
# usage: source/build/release.sh X.Y.Z "what changed"   (build, commit, push). Add --installer as a third word when the Windows app shell changed.
set -e
cd "$(dirname "$0")/../.."
git pull -q origin main --autostash
python3 source/build/build.py "$1" $3
find . -name __pycache__ -exec rm -rf {} +
git add -A
git commit -qm "GRO $1: $2${GRO_TRAILER:+

$GRO_TRAILER}"
git push -q origin main
git log --oneline -1
