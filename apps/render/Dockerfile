# hackOS render worker image (#1420). Build from the repo ROOT:
#   docker build -f apps/render/Dockerfile -t hackos-render .
#
# Chrome and FFmpeg draw campaign pieces here, apart from the API. It holds no brand art:
# the caller sends each edition's (docs/features/campaign-render.md § Render worker).

# Debian, not Alpine as the API: its Chromium and FFmpeg are the ones the templates are
# checked with. The digest is the multi-architecture index of node:22-trixie-slim.
FROM node:22-trixie-slim@sha256:45721e27b64d8e502e2f73c1662ecc4ec1e21da6c750402cbff7b508b4e42298 AS base

FROM base AS build
RUN corepack enable && corepack install --global pnpm@10.19.0 && pnpm --version
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY patches ./patches
COPY packages ./packages
COPY apps/render/package.json ./apps/render/
ENV PNPM_HOME=/root/.local/share/pnpm
RUN --mount=type=cache,id=pnpm-store,target=${PNPM_HOME}/store/v10 \
    pnpm install --frozen-lockfile --filter @hackos/render...
COPY apps/render/tsup.config.ts apps/render/tsconfig.json ./apps/render/
COPY apps/render/src ./apps/render/src
RUN pnpm --filter @hackos/render exec tsup
# The patches belong to other workspaces, as in the API image. The lockfile keeps the macOS
# and Linux builds of esbuild and sharp for every processor; the image needs its own.
RUN pnpm --config.allow-unused-patches=true --filter @hackos/render deploy --prod --legacy /app \
  && find /app/node_modules/.pnpm -maxdepth 1 \( -name '@esbuild+*' -o -name '@img+sharp-*' \) \
    ! -name "*[+-]linux-$(node -p process.arch)@*" -exec rm -rf {} +

FROM base AS deploy
# Debian's own packages at one date, so a rebuild gets the same versions. Raise the date to
# take the security updates of Chromium and FFmpeg. The base image brings no certificates
# for apt, so it borrows the ones inside Node.
# Only files are deleted: Docker on ZFS, as in production, cannot unpack an image that deletes
# a folder of its base.
ARG DEBIAN_SNAPSHOT=20261222T000000Z
RUN rm -f /etc/apt/sources.list.d/* \
  && for source in "debian trixie" "debian trixie-updates" "debian-security trixie-security"; do \
    set -- $source; \
    echo "deb [signed-by=/usr/share/keyrings/debian-archive-keyring.gpg check-valid-until=no] https://snapshot.debian.org/archive/$1/${DEBIAN_SNAPSHOT} $2 main"; \
  done > /etc/apt/sources.list \
  && node -p "tls.rootCertificates.join('\n')" > /tmp/ca.pem \
  && printf 'Acquire::Retries "5";\nAcquire::https::CAInfo "/tmp/ca.pem";\n' > /etc/apt/apt.conf.d/99snapshot \
  && apt-get update \
  && apt-get install -y --no-install-recommends \
    chromium-headless-shell ffmpeg fonts-dejavu-core fonts-noto-color-emoji tini \
  && rm /tmp/ca.pem /etc/apt/apt.conf.d/99snapshot \
  && find /var/lib/apt/lists /var/cache/apt /var/log -type f -delete

WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# The brand files the repo ships (src/brand/hackudc-2027.ts), at their paths in it.
COPY apps/web/public/fonts/hackudc-2027/arvo-regular.woff2 apps/web/public/fonts/hackudc-2027/arvo-bold.woff2 \
  ./repo/apps/web/public/fonts/hackudc-2027/
COPY apps/web/public/icons/brand-mark.svg ./repo/apps/web/public/icons/
COPY apps/web/public/errors/emilia-404.png ./repo/apps/web/public/errors/
COPY apps/render/art ./repo/apps/render/art

ENV NODE_ENV=production \
  HOME=/tmp \
  HACKOS_REPO_DIR=/app/repo \
  HYPERFRAMES_BROWSER_PATH=/usr/bin/chromium-headless-shell \
  HYPERFRAMES_NO_UPDATE_CHECK=1 \
  PRODUCER_RESTRICT_PAGE_NETWORK=true

USER node
EXPOSE 3002
HEALTHCHECK --interval=30s --timeout=5s --start-period=120s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:3002/readyz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

# tini passes SIGTERM on and collects the processes Chrome leaves without a parent.
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/worker.js"]
