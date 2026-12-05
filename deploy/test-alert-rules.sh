#!/usr/bin/env bash
# Validate the Prometheus rules and the example configurations (#539, #1367).
set -Eeuo pipefail
dir="$(cd "$(dirname "$0")/monitoring" && pwd)"
prometheus_image="prom/prometheus:v3.5.0"
run() {
  docker run --rm -v "$dir:/monitoring:ro" -w /monitoring --entrypoint "$1" "$2" "${@:3}"
}
run promtool "$prometheus_image" check rules hackos-alerts.rules.yml
run promtool "$prometheus_image" test rules hackos-alerts.test.yml
run promtool "$prometheus_image" check config --syntax-only prometheus-scrape.example.yml
run amtool prom/alertmanager:v0.28.1 check-config alertmanager.example.yml
run /bin/blackbox_exporter prom/blackbox-exporter:v0.27.0 --config.file=blackbox.yml --config.check
