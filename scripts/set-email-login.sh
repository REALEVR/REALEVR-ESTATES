#!/usr/bin/env bash
# Set the Gmail login the live website sends its emails with. Run on the server:
#   sudo bash /var/app/current/scripts/set-email-login.sh
# Needs a Gmail "app password" (Google Account > Security > 2-Step Verification > App passwords), not the normal password.
# It asks without showing the password, checks it with Google first, changes only those two lines, and restarts the site.
set -euo pipefail
ENV_FILE="${ENV_FILE:-/opt/realevr/env}"
SERVICE="${SERVICE:-realevr}"
APP_DIR="${APP_DIR:-/var/app/current}"

[ -w "$ENV_FILE" ] || { echo "Run this with sudo: $ENV_FILE cannot be changed."; exit 1; }
read -rp "Gmail address the site should send from: " MAIL
[[ "$MAIL" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$ ]] || { echo "That does not look like an email address. Nothing was changed."; exit 1; }
read -rsp "Paste its 16-letter app password, then press Enter (it will not show): " PASS; echo
PASS="$(printf '%s' "$PASS" | tr -d '[:space:]')"
[[ "$PASS" =~ ^[a-z]{16}$ ]] || { echo "An app password is 16 small letters. Nothing was changed."; exit 1; }

cd "$APP_DIR"
if ! CHECK_USER="$MAIL" CHECK_PASS="$PASS" node -e '
const m = require("nodemailer").createTransport({ service: "gmail", connectionTimeout: 10000, auth: { user: process.env.CHECK_USER, pass: process.env.CHECK_PASS } })
m.verify().then(() => process.exit(0), () => process.exit(1))'; then
    echo "Google did not accept that login. Nothing was changed."; exit 1
fi

umask 077
NEW="$(mktemp "$ENV_FILE.new.XXXXXX")"
trap 'rm -f "$NEW"' EXIT
grep -vE '^[[:space:]]*(export[[:space:]]+)?(EMAIL_USER|EMAIL_PASSWORD)=' "$ENV_FILE" > "$NEW" || true
[ -z "$(tail -c1 "$NEW")" ] || echo >> "$NEW"
printf "export EMAIL_USER='%s'\nexport EMAIL_PASSWORD='%s'\n" "$MAIL" "$PASS" >> "$NEW"
cp -p "$ENV_FILE" "$ENV_FILE.before-email-login"
cat "$NEW" > "$ENV_FILE" # keeps the file's owner and permissions
systemctl restart "$SERVICE"
for _ in $(seq 1 30); do
    if curl -fsS -o /dev/null --max-time 3 http://127.0.0.1:8080/; then echo "Done. The site is running and can send email."; exit 0; fi
    sleep 2
done
cat "$ENV_FILE.before-email-login" > "$ENV_FILE"
systemctl restart "$SERVICE"
echo "The site did not come back in a minute, so the old settings were put back."
exit 1
