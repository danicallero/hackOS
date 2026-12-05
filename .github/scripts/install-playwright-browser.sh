#!/usr/bin/env bash
# Install one Playwright browser on a Linux runner and prove it can launch, so a
# broken runner fails setup instead of every test (#1546).
# Usage: install-playwright-browser.sh <chromium|firefox|webkit>
set -uo pipefail

browser="${1:?browser required}"
apt_processes='apt|apt-get|dpkg'

apt_running() { pgrep -x "$apt_processes" >/dev/null; }

wait_for_apt_exit() {
  for _ in $(seq "$1"); do
    apt_running || return 0
    sleep 1
  done
  ! apt_running
}

# `timeout` cannot signal the root apt-get that Playwright starts through sudo:
# it survives, keeps the dpkg lock and makes every later attempt exit 100.
recover_apt() {
  if apt_running; then
    echo "Stopping package processes left by the failed attempt:"
    pgrep -a -x "$apt_processes"
    sudo pkill -TERM -x "$apt_processes"
    if ! wait_for_apt_exit 30; then
      sudo pkill -KILL -x "$apt_processes"
      wait_for_apt_exit 10 || echo "Package processes are still running"
    fi
  fi
  # An interrupted dpkg refuses further installs until it is reconfigured.
  sudo env DEBIAN_FRONTEND=noninteractive timeout --kill-after=10 60 dpkg --configure -a ||
    echo "dpkg --configure -a failed"
}

installed=false
for attempt in 1 2; do
  if timeout --kill-after=10 360 pnpm exec playwright install --with-deps "$browser"; then
    installed=true
    break
  fi
  echo "Install with system packages failed (attempt $attempt)"
  recover_apt
done

# The runner image may already have the libraries; the launch below decides.
if [[ "$installed" == false ]]; then
  timeout --kill-after=10 180 pnpm exec playwright install "$browser" || {
    echo "::error::Could not download the Playwright $browser browser"
    exit 1
  }
fi

# `playwright install` exits 0 with only a warning when libraries are missing.
# Launching fails and names them.
timeout --kill-after=10 60 node -e '
  const { [process.argv[1]]: type } = require("@playwright/test");
  type.launch().then((browser) => browser.close()).catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
' "$browser" || {
  echo "::error::Playwright $browser cannot launch on this runner; see the diagnostic above"
  exit 1
}
