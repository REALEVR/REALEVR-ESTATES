#!/bin/bash
# Runs as root before every deploy and config change. Safe to repeat.
set -euo pipefail
get() { /opt/elasticbeanstalk/bin/get-config environment -k "$1" 2>/dev/null || true; }
PARAM="$(get REALEVR_ENV_PARAM)"; PARAM="${PARAM:-/realevr-estates/env}"
TOKEN=$(curl -s -X PUT http://169.254.169.254/latest/api/token -H 'X-aws-ec2-metadata-token-ttl-seconds: 60')
REGION=$(curl -s -H "X-aws-ec2-metadata-token: $TOKEN" http://169.254.169.254/latest/meta-data/placement/region)

# 1. Settings from Parameter Store -> /opt/realevr/env (readable by the web process only)
python3 "$(dirname "$0")/load_env.py" "$PARAM" "$REGION" /opt/realevr/env
chgrp webapp /opt/realevr/env

# 2. Swap, so the build and image work never run out of memory on a 2 GB server
if ! swapon --show | grep -q /swapfile; then
  [ -f /swapfile ] || { fallocate -l 4G /swapfile; chmod 600 /swapfile; mkswap /swapfile; }
  swapon /swapfile
fi

# 3. ffmpeg (room-video to tour frames); Amazon Linux has no package for it
if ! command -v ffmpeg >/dev/null 2>&1; then
  tmp=$(mktemp -d)
  curl -fsSL https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-amd64-static.tar.xz -o "$tmp/f.tar.xz" \
    && tar -xJf "$tmp/f.tar.xz" -C "$tmp" \
    && install -m 755 "$tmp"/ffmpeg-*-static/ffmpeg "$tmp"/ffmpeg-*-static/ffprobe /usr/local/bin/ \
    || echo "[realevr] ffmpeg download failed; room-video capture will report it in infra health"
  rm -rf "$tmp"
fi

# 4. Self-signed origin certificate so Cloudflare can reach us over HTTPS ("Full" mode)
if [ ! -f /etc/pki/tls/certs/realevr-origin.crt ]; then
  mkdir -p /etc/pki/tls/certs /etc/pki/tls/private
  openssl req -x509 -nodes -newkey rsa:2048 -days 3650 -subj "/CN=estates.realevr.com" \
    -keyout /etc/pki/tls/private/realevr-origin.key -out /etc/pki/tls/certs/realevr-origin.crt
  chmod 600 /etc/pki/tls/private/realevr-origin.key
fi
