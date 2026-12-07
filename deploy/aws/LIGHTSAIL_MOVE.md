# Moving estates.realevr.com to AWS Lightsail: handoff

**Why:** the Railway trial expired; Railway removed the running site on 21 Nov 2026 and the owner's card is declined there.
Data is unaffected (DynamoDB + S3 in eu-north-1). Owner chose **Lightsail, 1 GB plan (~$7/month, IPv4 included), eu-north-1**.

## State (6 Dec 2026)
- Owner reports creating SSM SecureString **`/realevr-estates/env`** (Advanced tier, eu-north-1) holding Railway's
  Raw Editor variables (KEY=value or JSON). **Verify it exists first**; do not print its values.
- Deploy scripts in this branch: `.platform/scripts/load_env.py` (SSM -> `/opt/realevr/env`, skips RAILWAY_*/PORT/NODE_ENV),
  `.platform/scripts/setup_host.sh` (swap, static ffmpeg, self-signed origin cert),
  `.platform/hooks/prebuild/02_build.sh` (npm ci incl. dev + `npm run build`; VITE_* come from the env file),
  `.platform/scripts/start.sh`, `.platform/nginx/conf.d/realevr.conf` (443 -> 8080, 1 GB bodies, 1 h timeouts).
  They were written for Elastic Beanstalk; reuse them on Lightsail.
- The site reads AWS keys from the env file (`AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`, IAM user `pr-main`).

## Plan for Lightsail
1. Check `GetBundles` in eu-north-1 and pick the 1 GB Linux bundle with a public IPv4 (~$7). Ubuntu 24.04 blueprint.
2. Remote access without SSH keys: create an **SSM hybrid activation** (`CreateActivation`, registration limit 1, short expiry)
   with an IAM service role that has `AmazonSSMManagedInstanceCore` plus `ssm:GetParameter` on
   `/realevr-estates/env` (and `kms:Decrypt` via the `aws/ssm` key). The launch script installs/registers the SSM agent with it,
   so later steps run through `SendCommand`, and the server reads the parameter with that role.
3. Launch script / commands: Node 22, nginx, git, unzip, python3; 2 GB swap; clone this repo's branch (or upload a
   `deploy/aws/package.sh` bundle via S3 presigned URL) into `/var/app/current`; run `load_env.py`; build; run the app with
   systemd (`User=` an unprivileged account, `EnvironmentFile`-style via `start.sh`, `PORT=8080`, restart always); nginx config above.
4. Allocate + attach a Lightsail **static IP**; open ports 80 and 443 in the Lightsail firewall.
5. Test against the static IP with `Host: estates.realevr.com`: home 200, `/api/properties` (36 listings),
   login 401 for a bad user, `/api/country-spots/countries` (UG open, 6 spots), `/api/debug/property-keys` 401,
   no CORS echo for a foreign Origin, HSTS header.
6. Owner's single step: in Cloudflare DNS, set `estates` to an **A record -> static IP, proxied (orange cloud)**.
   Cloudflare SSL mode Flexible or Full both work (origin serves 80 and self-signed 443); Full (strict) needs a
   Cloudflare Origin Certificate instead.
7. Afterwards: delete the Railway project; update `docs/SECURITY.md`; still open: IoTec secret rotation, WhatsApp
   "Paid Message Account" error in Meta, reminder crons read a non-existent `BOOKINGS` table, sessions in memory.

## Done (6-7 Dec 2026)
- Lightsail instance `realevr-estates` (`micro_3_0`, Ubuntu 24.04, eu-north-1), static IP `realevr-estates-ip` =
  **16.192.255.143**; SSM managed instance `mi-0c00ed48465f2cf0c` (role `realevr-lightsail-ssm`; activation deleted).
- Node 22 (nodejs.org, checksum verified), nginx, aws-cli (snap, so run `load_env.py` with `PATH=$PATH:/snap/bin`),
  ffmpeg, 2 GB swap. App in `/var/app/current`, run as user `realevr`; `/opt/realevr/env` is `640 root:realevr`.
- Build on the 1 GB box works with `NODE_OPTIONS=--max-old-space-size=1536` (npm ci ~25 s, build ~50 s).
- Server-only files are kept in `deploy/aws/lightsail/`: `realevr.service` (systemd unit) and
  `realevr-http.conf` (port 80 server, next to `realevr.conf` for 443).
- `SendCommand` runs `sh`, not bash: send scripts base64-encoded and run them with `bash`.
- DNS `estates` -> A 16.192.255.143, proxied, set by GICT Africa (ticket #000188879). Live checks passed 7 Dec 2026.
