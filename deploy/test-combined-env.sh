#!/usr/bin/env bash
# Regression test: the canonical single env file must satisfy the validator.
set -Eeuo pipefail

deploy_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
test_dir="$(mktemp -d)"
trap 'rm -rf "$test_dir"' EXIT

config_file="$test_dir/hackos.env"
cp "$deploy_dir/.env.example" "$config_file"
perl -0pi -e 's/sha-0{40}/sha-1111111111111111111111111111111111111111/g; s/CHANGE_ME/test-secret-value-0123456789abcdef/g' "$config_file"
chmod 600 "$config_file"

check() { bash "$deploy_dir/scripts/check-env.sh" "$config_file" 2>&1; }
check >/dev/null

# The render worker needs its address and its secret only where it is enabled (#1420).
sed -i.bak 's/^COMPOSE_PROFILES=.*/COMPOSE_PROFILES=render/' "$config_file"
grep -q 'RENDER_WORKER_URL is missing' <<<"$(check || true)" || { echo 'an enabled render worker must have its address' >&2; exit 1; }
sed -i.bak 's|^RENDER_WORKER_URL=.*|RENDER_WORKER_URL=render:3002|' "$config_file"
grep -q 'RENDER_WORKER_URL must be' <<<"$(check || true)" || { echo 'the address of the render worker must be an origin' >&2; exit 1; }
sed -i.bak 's|^RENDER_WORKER_URL=.*|RENDER_WORKER_URL=https://render.example.com|' "$config_file"
grep -q 'RENDER_SECRET is missing' <<<"$(check || true)" || { echo 'an enabled render worker must need its secret' >&2; exit 1; }
sed -i.bak "s/^RENDER_SECRET=.*/RENDER_SECRET=test-secret-value-0123456789abcdef/" "$config_file"
check >/dev/null

# #1420: the API was told where the render worker is, but had no network to reach it.
docker compose --env-file "$config_file" --file "$deploy_dir/docker-compose.yml" config --format json |
  python3 -c '
import json, sys
services = json.load(sys.stdin)["services"]
callers = {name for name, s in services.items() if (s.get("environment") or {}).get("RENDER_WORKER_URL")}
apart = {name for name in callers if "render" not in services[name]["networks"]}
assert {"api", "worker"} <= callers, f"who calls the render worker: {callers}"
sys.exit(f"cannot reach the render worker: {sorted(apart)}" if apart else 0)
'
echo 'combined env contract: passed'
