# Hosting on AWS Elastic Beanstalk

The site runs as a single-instance Elastic Beanstalk environment (Node.js on Amazon Linux 2023) in
eu-north-1, next to the DynamoDB tables and the S3 tour bucket.

- **Settings** live in one SSM Parameter Store SecureString, `/realevr-estates/env` (Advanced tier), holding the
  `KEY=value` lines (or JSON) that used to be Railway variables. `.platform/scripts/load_env.py` writes them to
  `/opt/realevr/env` on every deploy and config change; `.platform/scripts/start.sh` loads them before `node`.
  To change a setting: edit the parameter, then restart the app server (or redeploy).
- **Build** happens on the server (`.platform/hooks/prebuild/02_build.sh`) because the browser bundle needs the
  `VITE_*` settings at build time.
- **Host setup** (`.platform/scripts/setup_host.sh`): 4 GB swap, a static `ffmpeg`, and a self-signed certificate so
  Cloudflare can connect over HTTPS ("Full" SSL mode). nginx listens on 80 and 443 (`.platform/nginx/conf.d/realevr.conf`).
- **Deploy:** `deploy/aws/package.sh` builds `realevr-eb.zip`; upload it as a new application version and deploy it.
