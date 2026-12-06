#!/usr/bin/env python3
"""Fetch the site's settings (one SecureString in SSM Parameter Store, pasted from Railway's Raw Editor
in either KEY=value or JSON form) and write them as a shell file the web process sources at start."""
import json, os, shlex, subprocess, sys

name, region, out = sys.argv[1], sys.argv[2], sys.argv[3]
raw = subprocess.run(
    ["aws", "ssm", "get-parameter", "--name", name, "--with-decryption", "--region", region,
     "--query", "Parameter.Value", "--output", "text"],
    check=True, capture_output=True, text=True).stdout.strip()

pairs = {}
if raw.startswith("{"):
    pairs = {k: "" if v is None else str(v) for k, v in json.loads(raw).items()}
else:
    for line in raw.splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        if line.startswith("export "):
            line = line[7:]
        k, v = line.split("=", 1)
        k, v = k.strip(), v.strip()
        if len(v) >= 2 and v[0] == v[-1] and v[0] in "'\"":
            v = v[1:-1]
        pairs[k] = v

SKIP_PREFIX = ("RAILWAY_",)
SKIP = {"PORT", "NODE_ENV"}
lines = [f"export {k}={shlex.quote(v)}" for k, v in sorted(pairs.items())
         if k.isidentifier() and not k.startswith(SKIP_PREFIX) and k not in SKIP]
os.makedirs(os.path.dirname(out), exist_ok=True)
tmp = out + ".tmp"
with open(tmp, "w") as f:
    f.write("\n".join(lines) + "\n")
os.chmod(tmp, 0o640)
os.replace(tmp, out)
print(f"[realevr] loaded {len(lines)} settings into {out}")
