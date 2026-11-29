#!/usr/bin/env bash
# Decide which heavy CI jobs a pull request can affect (see .github/workflows/ci.yml,
# job "changes"). Usage: classify-pr-jobs.sh <base-ref>; prints
# `api=true|false`, `web=true|false`, `browser=true|false`, `mobile=true|false`.
# Lint, typecheck and the container test always run. An unrecognised path turns
# every job on, so a new top-level file can never silently skip a suite.
set -Eeuo pipefail

base_ref="${1:?base ref required}"
changed_files="$(git diff --name-only "origin/${base_ref}...HEAD")"

api=false web=false browser=false mobile=false
all() { api=true web=true browser=true mobile=true; }

while IFS= read -r path; do
  [[ -n "$path" ]] || continue
  case "$path" in
    # Workspace-wide inputs: dependencies, toolchain and the workflow itself.
    pnpm-lock.yaml|pnpm-workspace.yaml|package.json|patches/*|packages/*|.node-version|.npmrc|biome.json|tsconfig*.json|scripts/*|.github/workflows/ci.yml|.github/actions/*|.github/scripts/classify-pr-jobs.sh)
      all
      ;;
    apps/api/*)
      api=true
      ;;
    # The browser smoke exercises the web app; web unit tests only read apps/web.
    apps/web/*)
      web=true
      browser=true
      ;;
    e2e/browser/*)
      browser=true
      ;;
    apps/mobile/*|e2e/mobile/*)
      mobile=true
      ;;
    # Documentation, plans, deployment files and other workflows are checked by
    # lint and the deployment tests, which always run.
    docs/*|plan/*|*.md|deploy/*|infra/*|docker-compose.yml|.claude/*|.github/*|LICENSE.md|google-wallet-event-ticket.json)
      ;;
    *)
      all
      ;;
  esac
done <<< "$changed_files"

printf 'api=%s\nweb=%s\nbrowser=%s\nmobile=%s\n' "$api" "$web" "$browser" "$mobile"
