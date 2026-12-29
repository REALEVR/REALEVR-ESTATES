#!/usr/bin/env bash
# Replace the Claude (Anthropic) key on the live server. Run on the server:
#   sudo bash /var/app/current/scripts/set-claude-key.sh
# It asks for the key without showing it, checks it with Anthropic first, changes only that one line, and restarts the site.
# If the key is refused, nothing changes. No key is ever printed or passed on a command line.
set -euo pipefail
ENV_FILE="${ENV_FILE:-/opt/realevr/env}"
SERVICE="${SERVICE:-realevr}"

[ -w "$ENV_FILE" ] || { echo "Run this with sudo: $ENV_FILE cannot be changed."; exit 1; }
read -rsp "Paste the new Claude key, then press Enter (it will not show): " KEY; echo
KEY="$(printf '%s' "$KEY" | tr -d '[:space:]')"
[[ "$KEY" =~ ^sk-ant-[A-Za-z0-9_-]{20,}$ ]] || { echo "That does not look like a Claude key (they start with sk-ant-). Nothing was changed."; exit 1; }

CODE="$(printf 'header = "x-api-key: %s"\n' "$KEY" | curl -sS -o /dev/null -w '%{http_code}' --max-time 20 -K - -H 'anthropic-version: 2023-06-01' https://api.anthropic.com/v1/models || true)"
if [ "$CODE" != "200" ]; then echo "Anthropic did not accept that key (answer: $CODE). Nothing was changed."; exit 1; fi

umask 077
NEW="$(mktemp "$ENV_FILE.new.XXXXXX")"
trap 'rm -f "$NEW"' EXIT
grep -vE '^[[:space:]]*(export[[:space:]]+)?ANTHROPIC_API_KEY=' "$ENV_FILE" > "$NEW" || true
[ -z "$(tail -c1 "$NEW")" ] || echo >> "$NEW"
printf "export ANTHROPIC_API_KEY='%s'\n" "$KEY" >> "$NEW"
cp -p "$ENV_FILE" "$ENV_FILE.before-claude-key"
cat "$NEW" > "$ENV_FILE" # keeps the file's owner and permissions
systemctl restart "$SERVICE"
for _ in $(seq 1 30); do
    if curl -fsS -o /dev/null --max-time 3 http://127.0.0.1:8080/; then echo "Done. The new key is in use and the site is running."; exit 0; fi
    sleep 2
done
cat "$ENV_FILE.before-claude-key" > "$ENV_FILE"
systemctl restart "$SERVICE"
echo "The site did not come back in a minute, so the old settings were put back."
exit 1
