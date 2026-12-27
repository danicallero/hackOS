#!/usr/bin/env bash
# Decide whether a pull request can affect the production web build or the
# API/web/render Docker images (see .github/workflows/ci.yml, job "build").
# Usage: classify-pr-build.sh <base-ref>; prints `build=true|false`.
set -Eeuo pipefail

base_ref="${1:?base ref required}"
changed_files="$(git diff --name-only "origin/${base_ref}...HEAD")"

build=false
while IFS= read -r path; do
  [[ -n "$path" ]] || continue
  case "$path" in
    # What only the Docker build can break: the Dockerfiles, the build context
    # filter, dependency resolution (`pnpm install`/`pnpm deploy --prod` in the
    # image), the build tool configuration the Dockerfiles copy file by file, and
    # the memory collector's Go source.
    apps/api/Dockerfile|apps/web/Dockerfile|apps/render/Dockerfile|.dockerignore|pnpm-lock.yaml|pnpm-workspace.yaml|package.json|patches/*|packages/*|.github/workflows/ci.yml|.github/scripts/classify-pr-build.sh)
      build=true
      ;;
    apps/api/package.json|apps/api/tsconfig*.json|apps/api/tsup.config.ts|deploy/metrics/main.go)
      build=true
      ;;
    apps/web/package.json|apps/web/next.config.ts|apps/web/tsconfig.json|apps/web/postcss.config.mjs|apps/web/components.json|apps/web/public/*)
      build=true
      ;;
    # Source under the directories the Dockerfiles COPY wholesale is compiled by
    # the CI jobs themselves (`tsup` in the migration upgrade check, `next build`
    # in every browser shard, the render typecheck and tests) and again by the post-merge image build.
    apps/api/src/*|apps/api/db/*|apps/api/scripts/*|apps/api/assets/*|apps/web/src/*|apps/web/test/*|apps/web/docs/*|apps/render/src/*|apps/render/test/*)
      ;;
    # Any other file inside an app (a new top-level file the Dockerfile may not
    # copy, for example) is checked by the image build.
    apps/api/*|apps/web/*|apps/render/*)
      build=true
      ;;
  esac
done <<< "$changed_files"

printf 'build=%s\n' "$build"
