#!/bin/bash
# Builds the Elastic Beanstalk source bundle from the current commit: deploy/aws/realevr-eb.zip
# (The Procfile lives here, not at the repo root, so it cannot change how other hosts start the app.)
set -euo pipefail
root=$(git rev-parse --show-toplevel); out="$root/deploy/aws/realevr-eb.zip"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
git -C "$root" archive HEAD | tar -x -C "$tmp"
cp "$root/deploy/aws/Procfile" "$tmp/Procfile"
rm -rf "$tmp/android" "$tmp/deploy"
(cd "$tmp" && rm -f "$out" && zip -qr -X "$out" .)
echo "$out"
