#!/usr/bin/env bash
# Decide whether a pull request can affect the production web build or the
# API/web Docker images (see .github/workflows/ci.yml, job "build").
# Usage: classify-pr-build.sh <base-ref>; prints `build=true|false`.
set -Eeuo pipefail

base_ref="${1:?base ref required}"
changed_files="$(git diff --name-only "origin/${base_ref}...HEAD")"

build=false
while IFS= read -r path; do
  [[ -n "$path" ]] || continue
  case "$path" in
    apps/api/Dockerfile|apps/web/Dockerfile|.dockerignore|pnpm-lock.yaml|pnpm-workspace.yaml|package.json|patches/*|packages/shared/*|.github/workflows/ci.yml|.github/scripts/classify-pr-build.sh)
      build=true
      ;;
    apps/web/src/*.test.ts|apps/web/src/*.test.tsx|apps/web/test/*|apps/web/docs/*)
      ;;
    apps/web/*|apps/api/src/*|apps/api/db/*|apps/api/scripts/*|apps/api/assets/*|apps/api/package.json|apps/api/tsconfig*.json|apps/api/tsup.config.ts|deploy/metrics/main.go)
      build=true
      ;;
  esac
done <<< "$changed_files"

printf 'build=%s\n' "$build"
