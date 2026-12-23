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

# The render worker needs its address, its secret and its brand folder only where it is enabled (#1420).
sed -i.bak 's/^COMPOSE_PROFILES=.*/COMPOSE_PROFILES=render/' "$config_file"
grep -q 'RENDER_WORKER_URL is missing' <<<"$(check || true)" || { echo 'an enabled render worker must have its address' >&2; exit 1; }
sed -i.bak 's|^RENDER_WORKER_URL=.*|RENDER_WORKER_URL=render:3002|' "$config_file"
grep -q 'RENDER_WORKER_URL must be' <<<"$(check || true)" || { echo 'the address of the render worker must be an origin' >&2; exit 1; }
sed -i.bak 's|^RENDER_WORKER_URL=.*|RENDER_WORKER_URL=https://render.example.com|' "$config_file"
grep -q 'RENDER_SECRET is missing' <<<"$(check || true)" || { echo 'an enabled render worker must need its secret' >&2; exit 1; }
sed -i.bak "s/^RENDER_SECRET=.*/RENDER_SECRET=test-secret-value-0123456789abcdef/; s|^HACKOS_BRAND_DIR=.*|HACKOS_BRAND_DIR=$test_dir/none|" "$config_file"
grep -q 'HACKOS_BRAND_DIR must be' <<<"$(check || true)" || { echo 'an enabled render worker must need its brand folder' >&2; exit 1; }
mkdir "$test_dir/none"
check >/dev/null
echo 'combined env contract: passed'
