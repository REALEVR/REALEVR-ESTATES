#!/bin/bash
set -a; . /opt/realevr/env; set +a
export NODE_ENV=production
exec node dist/index.js
