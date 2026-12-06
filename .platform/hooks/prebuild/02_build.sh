#!/bin/bash
# Build the site on the server, where the settings (incl. the build-time VITE_* ones) are available.
set -euo pipefail
cd /var/app/staging
set -a; . /opt/realevr/env; set +a
export NODE_OPTIONS=--max-old-space-size=3072
npm ci --include=dev --no-audit --no-fund
npm run build
test -f dist/index.js
chown -R webapp:webapp /var/app/staging
