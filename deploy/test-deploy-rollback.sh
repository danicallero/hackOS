#!/usr/bin/env bash
# Regression test (#1276, #1327): a release that fails to start must not leave
# the environment down, and a healthy release replaces each application
# service without stopping the old replica first. Runs deploy/incus-deploy.sh
# against a fake Docker that models containers per service.
set -Eeuo pipefail

deploy_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
deploy_script="$deploy_dir/incus-deploy.sh"
root="$(mktemp -d)"
trap 'rm -rf "$root"' EXIT

old=sha-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
new=sha-bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb

mkdir -p "$root/bin"
cat >"$root/bin/docker" <<'FAKE'
#!/usr/bin/env bash
# Minimal Docker/Compose double. Each container is a file
# $FAKE_ROOT/containers/<id> holding "<service> <tag>"; the config hash of an
# application service is its image tag.
set -Eeuo pipefail
r="$FAKE_ROOT"
c="$r/containers"
mkdir -p "$c"
tag_for() {
  case "$1" in
    api|worker|migrate|render) printf '%s' "$API_IMAGE_TAG" ;;
    web) printf '%s' "$WEB_IMAGE_TAG" ;;
    *) printf 'static' ;;
  esac
}
ids_for() {
  local f
  for f in "$c"/*; do
    [[ -e "$f" ]] || continue
    [[ "$(cut -d' ' -f1 "$f")" == "$1" ]] && basename "$f"
  done
  return 0
}
create() {
  local n
  n="$(cat "$r/next-id" 2>/dev/null || echo 1)"
  printf '%s\n' "$((n + 1))" >"$r/next-id"
  printf '%s %s\n' "$1" "$(tag_for "$1")" >"$c/cid-$1-$n"
  echo "create $1 $(tag_for "$1")" >>"$r/calls"
}
if [[ "${1:-}" == compose && "${2:-}" == version ]]; then echo 'Docker Compose v2.test'; exit 0; fi
if [[ "${1:-}" == image && "${2:-}" == inspect ]]; then
  image="${*: -1}"
  printf '%s\n' "${image##*:sha-}"
  exit 0
fi
if [[ "${1:-}" == inspect ]]; then
  format="$3"; id="$4"
  [[ -e "$c/$id" ]] || exit 1
  read -r svc tag <"$c/$id"
  case "$format" in
    *Config.Image*)
      [[ "$tag" == static ]] && { echo "$svc:latest"; exit 0; }
      printf 'ghcr.io/danicallero/hackos-%s:%s\n' "${svc/worker/api}" "$tag" ;;
    *Health.Status*)
      if grep -qx "$svc $tag" "$r/bad" 2>/dev/null; then echo unhealthy; else echo healthy; fi ;;
    *State.Status*) echo running ;;
    *config-hash*) echo "$tag" ;;
  esac
  exit 0
fi
# A shell command in an image, whose files are $FAKE_ROOT/images/<tag>.
if [[ "${1:-}" == run ]]; then
  image="${*: -3:1}"
  mkdir -p "$r/images/${image##*:}/db/migrations"
  cd "$r/images/${image##*:}"
  exec sh -c "${*: -1}"
fi
if [[ "${1:-}" == start ]]; then
  shift
  for id in "$@"; do echo "start $(cat "$c/$id")" >>"$r/calls"; done
  exit 0
fi
if [[ "${1:-}" == stop || "${1:-}" == rm ]]; then
  action="$1"; shift
  for id in "$@"; do
    [[ "$id" == --* ]] && continue
    [[ -e "$c/$id" ]] || continue
    echo "$action $(cat "$c/$id")" >>"$r/calls"
    # stop keeps the record until rm, like Docker.
    [[ "$action" == rm ]] && rm -f "$c/$id"
  done
  exit 0
fi
[[ "${1:-}" == compose ]] || exit 0
shift
while [[ "${1:-}" == --* ]]; do
  case "$1" in --env-file|--file|--project-name) shift 2 ;; *) shift ;; esac
done
sub="${1:-}"; shift || true
printf '%s api=%s web=%s %s\n' "$sub" "${API_IMAGE_TAG:-}" "${WEB_IMAGE_TAG:-}" "$*" >>"$r/calls"
case "$sub" in
  ps) ids_for "${*: -1}" ;;
  pull) if [[ " $* " == *" render "* && -f "$r/render-missing" ]]; then echo 'manifest unknown' >&2; exit 1; fi ;;
  config) if [[ " $* " == *" --services "* && -f "$r/render-on" ]]; then echo render; elif [[ " $* " == *" --hash "* ]]; then printf '%s %s\n' "${*: -1}" "$(tag_for "${*: -1}")"; fi ;;
  run)
    if [[ " $* " == *" migrate "* ]]; then
      if [[ -f "$r/migrate-fails" ]]; then echo 'migration failed' >&2; exit 1; fi
      for undo in "$r/images/$API_IMAGE_TAG"/db/planned-stops/*.undo.sql; do
        [[ -e "$undo" ]] || continue
        name="$(basename "$undo" .undo.sql)"
        grep -qx "$name.sql" "$r/ledger" 2>/dev/null && continue
        [[ "$*" == *hackos.services_stopped=on* ]] || { echo 'needs a planned stop' >&2; exit 1; }
        echo "$name.sql" >>"$r/ledger"
      done
    fi ;;
  exec)
    case "$*" in
      *pg_dump*) echo dump ;;
      *pg_restore*) echo 'TABLE DATA public _migrations' ;;
      *to_regclass*) echo t ;;
      *"name = '"*) all="$*"; name="${all##*name = \'}"; grep -cx "${name%%\'*}" "$r/ledger" 2>/dev/null || true ;;
      # The fake way back is the name of what it undoes; the fake check, its own report.
      *--single-transaction*) read -r name; grep -vx "$name.sql" "$r/ledger" >"$r/ledger.new" || true; mv "$r/ledger.new" "$r/ledger" ;;
      *psql*) cat ;;
    esac ;;
  up)
    if [[ "$*" == *force-recreate* && -f "$r/cut" ]]; then rm -f "$r/cut"; kill -HUP "$PPID"; fi
    scale="" services=() force=false
    while (($#)); do
      case "$1" in
        --force-recreate) force=true ;;
        --scale) scale="$2"; shift ;;
        --wait-timeout|--pull) shift ;;
        --*) ;;
        *) services+=("$1") ;;
      esac
      shift
    done
    for svc in "${services[@]}"; do
      if [[ "$force" == true ]]; then
        for id in $(ids_for "$svc"); do rm -f "$c/$id"; done
        create "$svc"
      elif [[ -n "$scale" && "${scale%%=*}" == "$svc" ]]; then
        while (($(ids_for "$svc" | grep -c . || true) < ${scale#*=})); do create "$svc"; done
      elif [[ -z "$(ids_for "$svc")" ]]; then
        create "$svc"
      fi
    done ;;
esac
FAKE
printf '#!/usr/bin/env bash\nexit 0\n' >"$root/bin/flock"
printf '#!/usr/bin/env bash\nexit 0\n' >"$root/bin/mountpoint"
printf '#!/usr/bin/env bash\nexit 0\n' >"$root/check-env.sh"
chmod 700 "$root/bin/"* "$root/check-env.sh"

# run_deploy <environment> <topology> <scenario> [deploy_api] [deploy_web]
#   topology: proxy (rolling) | legacy (api/web still publish ports)
#   scenario: ok | api-unhealthy | migrate-fails | render-on | render-missing |
#             render-unhealthy | cut (HUP while the new API starts)
# $planned: new (the new release adds a migration that needs a planned stop) |
#   refused (its check says STOP) | back (the running release has it and $new does not)
# $locked: the maintenance folder belongs to somebody else
run_deploy() {
  local environment="$1" topology="$2" scenario="$3" svc
  export FAKE_ROOT="$root/fake" HACKOS_APP_DIR="$root/app"
  rm -rf "$FAKE_ROOT" "$HACKOS_APP_DIR"
  mkdir -p "$FAKE_ROOT/containers" "$HACKOS_APP_DIR/data"
  touch "$HACKOS_APP_DIR/docker-compose.yml"
  printf 'HACKOS_DATA_DIR=%s\n' "$HACKOS_APP_DIR/data" >"$root/hackos.env"
  chmod 600 "$root/hackos.env"
  for svc in api worker web; do printf '%s %s\n' "$svc" "$old" >"$FAKE_ROOT/containers/cid-$svc-old"; done
  for svc in postgres valkey minio; do printf '%s static\n' "$svc" >"$FAKE_ROOT/containers/cid-$svc"; done
  [[ "$topology" == proxy ]] && printf 'proxy static\n' >"$FAKE_ROOT/containers/cid-proxy"
  printf 'API_IMAGE_TAG=%s\nWEB_IMAGE_TAG=%s\n' "$old" "$old" >"$HACKOS_APP_DIR/.image-tags"
  case "$scenario" in
    api-unhealthy) printf 'api %s\n' "$new" >"$FAKE_ROOT/bad" ;;
    migrate-fails) touch "$FAKE_ROOT/migrate-fails" ;;
    render-on) touch "$FAKE_ROOT/render-on" ;;
    render-missing) touch "$FAKE_ROOT/render-on" "$FAKE_ROOT/render-missing" ;;
    render-unhealthy) touch "$FAKE_ROOT/render-on"; printf 'render %s\n' "$new" >"$FAKE_ROOT/bad" ;;
    cut) touch "$FAKE_ROOT/cut" ;;
  esac
  [[ -z "${locked:-}" ]] || ln -s /dev/null "$HACKOS_APP_DIR/data/maintenance"
  touch "$FAKE_ROOT/ledger"
  local with_it="$new"
  [[ "${planned:-}" == back ]] && with_it="$old"
  if [[ -n "${planned:-}" ]]; then
    mkdir -p "$FAKE_ROOT/images/$with_it/db/migrations" "$FAKE_ROOT/images/$with_it/db/planned-stops"
    touch "$FAKE_ROOT/images/$with_it/db/migrations/9001_big.sql"
    echo 9001_big >"$FAKE_ROOT/images/$with_it/db/planned-stops/9001_big.undo.sql"
    echo 'RESULT: fine' >"$FAKE_ROOT/images/$with_it/db/planned-stops/9001_big.check.sql"
  fi
  case "${planned:-}" in
    refused) printf 'STOP: a team in room 1\nRESULT: no\n' >"$FAKE_ROOT/images/$new/db/planned-stops/9001_big.check.sql" ;;
    back) echo 9001_big.sql >"$FAKE_ROOT/ledger" ;;
  esac
  set +e
  PATH="$root/bin:$PATH" HACKOS_LOCK_HELD=true HACKOS_CONFIG_FILE="$root/hackos.env" \
    HACKOS_SECRETS_FILE="$root/none" HACKOS_CHECK_ENV_FILE="$root/check-env.sh" \
    HACKOS_BACKUP_FILE="$root/none" HACKOS_RELEASE_DIR="$root/releases" HACKOS_DRAIN_SECONDS=0 \
    bash "$deploy_script" "$environment" "$new" "${4:-true}" "${5:-true}" "${6:-manual}" >"$root/out" 2>&1
  status=$?
  set -e
}

fail() { echo "FAIL: $1" >&2; cat "$root/out" >&2; exit 1; }
# The tags of a service's containers, one per line.
running() {
  local f
  for f in "$FAKE_ROOT/containers"/*; do
    read -r svc tag <"$f"
    [[ "$svc" == "$1" ]] && echo "$tag"
  done
  return 0
}

# Zero-downtime path: each service gets a new replica before the old stops.
run_deploy staging proxy ok
[[ $status -eq 0 ]] || fail "healthy release should deploy"
for svc in api worker web; do
  [[ "$(running "$svc")" == "$new" ]] || fail "$svc should run exactly one $new replica"
done
grep -q "API_IMAGE_TAG=$new" "$HACKOS_APP_DIR/.image-tags" || fail "state file should record the new release"
if grep -q "force-recreate" "$FAKE_ROOT/calls"; then fail "a rolling deploy must not force-recreate"; fi
for svc in worker api web; do
  create_line="$(grep -n "^create $svc $new" "$FAKE_ROOT/calls" | cut -d: -f1)"
  stop_line="$(grep -n "^stop $svc $old" "$FAKE_ROOT/calls" | cut -d: -f1)"
  [[ -n "$create_line" && -n "$stop_line" && "$create_line" -lt "$stop_line" ]] ||
    fail "$svc: the new replica must start before the old one stops"
done
[[ "$(grep -n '^create worker' "$FAKE_ROOT/calls" | cut -d: -f1)" -lt "$(grep -n '^create api' "$FAKE_ROOT/calls" | cut -d: -f1)" ]] ||
  fail "the worker must roll before the API"

# A web-only release leaves an unchanged API and worker alone.
run_deploy staging proxy ok false true
[[ $status -eq 0 ]] || fail "web-only release should deploy"
[[ "$(running api)" == "$old" && "$(running web)" == "$new" ]] || fail "web-only release must keep the API"
grep -q "SKIP: api unchanged" "$root/out" || fail "an unchanged API should be skipped"

# A replica that never becomes healthy is discarded; the old one never stopped.
run_deploy staging proxy api-unhealthy
[[ $status -ne 0 ]] || fail "unhealthy release must fail the deployment"
[[ "$(running api)" == "$old" ]] || fail "only the previous API replica may remain"
if grep -q "^stop api $old" "$FAKE_ROOT/calls"; then fail "the serving API must not be stopped"; fi
[[ "$(running worker)" == "$old" ]] || fail "the already rolled worker must return to $old"
grep -q "ROLLBACK: rolling worker back to $old" "$root/out" || fail "worker rollback should be reported"
grep -q "API_IMAGE_TAG=$old" "$HACKOS_APP_DIR/.image-tags" || fail "state file must keep the previous release"
[[ ! -e "$HACKOS_APP_DIR/.release-policy" ]] || fail "staging must not write a release hold"

# First release with the proxy: one-time move of the published ports.
run_deploy staging legacy ok
[[ $status -eq 0 ]] || fail "first release with the proxy should deploy"
[[ "$(running api)" == "$new" && "$(running proxy)" == static ]] || fail "the proxy must start with the release"

run_deploy staging legacy api-unhealthy
[[ $status -ne 0 ]] || fail "unhealthy first release must fail"
[[ "$(running api)" == "$old" && "$(running worker)" == "$old" ]] || fail "API and worker must be rolled back to $old"
grep -q "ROLLBACK: API and worker are healthy on $old" "$root/out" || fail "rollback should be reported"
[[ "$(running proxy)" == static ]] || fail "the proxy must serve the restored release"

run_deploy staging proxy migrate-fails
[[ $status -ne 0 ]] || fail "a failing migration must fail the deployment"
[[ "$(running api)" == "$old" ]] || fail "a failing migration must leave the running API untouched"
if grep -q "^create api" "$FAKE_ROOT/calls"; then fail "no API replica may start after a failed migration"; fi

run_deploy production proxy api-unhealthy
[[ $status -ne 0 && "$(running api)" == "$old" ]] || fail "production must keep the serving release"
grep -q "^tag=$old$" "$HACKOS_APP_DIR/.release-policy" || fail "production must hold at the serving release"
grep -q "reason=failed-release:$new" "$HACKOS_APP_DIR/.release-policy" || fail "hold must name the failed release"

# The render worker is optional (#1420): a host that does not turn it on never hears of it.
run_deploy staging proxy ok
if grep -q "render" "$FAKE_ROOT/calls"; then fail "a host without the render worker must not touch it"; fi
run_deploy staging proxy render-on
[[ $status -eq 0 && "$(running render)" == "$new" ]] || fail "an enabled render worker should be deployed"
[[ "$(grep -n '^create render' "$FAKE_ROOT/calls" | cut -d: -f1)" -gt "$(grep -n '^create web' "$FAKE_ROOT/calls" | cut -d: -f1)" ]] ||
  fail "the render worker must go last"
# Its failure is reported, and never takes the release back.
for scenario in render-missing render-unhealthy; do
  run_deploy production proxy "$scenario"
  [[ $status -eq 0 && "$(running api)" == "$new" ]] || fail "$scenario must keep the release"
  grep -q "ERROR: the render worker is not running" "$root/out" || fail "$scenario must be reported"
  [[ ! -e "$HACKOS_APP_DIR/.release-policy" ]] || fail "$scenario must not hold the release"
done

# Planned stop (#2092): the old release never runs beside a schema it cannot use.
line_of() { grep -n -m 1 -- "$1" "$FAKE_ROOT/calls" | cut -d: -f1; }
applied() { grep -qx 9001_big.sql "$FAKE_ROOT/ledger"; }
nothing_left() {
  [[ ! -e "$HACKOS_APP_DIR/data/maintenance/state.json" ]] || fail "$1: the maintenance screen must go"
  [[ ! -e "$HACKOS_APP_DIR/.planned-stop" ]] || fail "$1: no planned stop may be left half done"
}
only_release() {
  [[ "$(running api)" == "$2" && "$(running worker)" == "$2" ]] || fail "$1: API and worker must run $2"
}

planned=new run_deploy staging proxy ok
[[ $status -eq 0 ]] || fail "a planned stop should deploy"
only_release "planned stop" "$new"; applied || fail "the migration must be applied"
nothing_left "planned stop"
for svc in api worker; do
  [[ "$(line_of "^stop $svc $old")" -lt "$(line_of 'services_stopped=on')" ]] || fail "$svc must stop before the migration"
  [[ "$(line_of 'services_stopped=on')" -lt "$(line_of "^create $svc $new")" ]] || fail "$svc must start after the migration"
done
[[ "$(line_of pg_dump)" -lt "$(line_of 'services_stopped=on')" ]] || fail "the dump must come before the migration"
[[ -s "$(echo "$HACKOS_APP_DIR"/planned-stops/*.dump)" ]] || fail "the dump must stay on the host"
[[ "$(running web)" == "$new" ]] || fail "the web must follow"

planned=refused run_deploy staging proxy ok
[[ $status -ne 0 ]] || fail "a refused check must fail the deployment"
if grep -qE '^(stop|create|start) ' "$FAKE_ROOT/calls"; then fail "a refused check must not touch any service"; fi
applied && fail "a refused check must not migrate"
nothing_left "refused check"

locked=yes planned=new run_deploy staging proxy ok
[[ $status -ne 0 ]] || fail "a maintenance folder that cannot be written must fail the deployment"
grep -q "there would be no maintenance screen" "$root/out" || fail "it must say which folder"
if grep -qE '^(stop|create|start) ' "$FAKE_ROOT/calls"; then fail "it must not touch any service"; fi
[[ ! -e "$HACKOS_APP_DIR/.planned-stop" ]] || fail "it must not start the planned stop"

planned=new run_deploy staging proxy migrate-fails
[[ $status -ne 0 ]] || fail "a failed migration must fail the planned stop"
grep -q "^start api $old" "$FAKE_ROOT/calls" || fail "the same API container must start again"
if grep -q "^create api" "$FAKE_ROOT/calls"; then fail "nothing may be recreated after a failed migration"; fi
only_release "failed migration" "$old"; nothing_left "failed migration"

planned=new run_deploy production proxy api-unhealthy true true promote
[[ $status -ne 0 ]] || fail "an unhealthy release must fail the planned stop"
applied && fail "the migration must be undone before the previous release starts"
only_release "unhealthy release" "$old"; nothing_left "unhealthy release"
grep -q "^tag=$old$" "$HACKOS_APP_DIR/.release-policy" || fail "production must hold at the previous release"

planned=new run_deploy staging proxy cut
[[ $status -ne 0 ]] || fail "a lost connection must fail the planned stop"
applied && fail "a lost connection must undo the migration"
only_release "lost connection" "$old"; nothing_left "lost connection"
grep -q "the previous release is serving traffic" "$root/out" || fail "a lost connection must still say how it ended"

planned=new run_deploy production proxy ok true true automatic
[[ $status -ne 0 ]] || fail "the automatic updater must not start a planned stop"
if grep -qE '^(stop|create) ' "$FAKE_ROOT/calls"; then fail "the automatic updater must not touch any service"; fi

planned=back run_deploy staging proxy ok
[[ $status -ne 0 ]] || fail "an older release must be refused on a newer schema"
only_release "older release" "$old"; applied || fail "a refused way back must not touch the schema"

planned=back run_deploy staging proxy ok true true rollback
[[ $status -eq 0 ]] || fail "an explicit rollback should go back"
applied && fail "the rollback must undo the migration"
only_release "rollback" "$new"; nothing_left "rollback"

planned=back run_deploy staging proxy api-unhealthy true true rollback
[[ $status -ne 0 ]] || fail "a rollback to an unhealthy release must fail"
applied || fail "a failed rollback must migrate again"
only_release "failed rollback" "$old"; nothing_left "failed rollback"

echo "deploy rollback regression: ok"
