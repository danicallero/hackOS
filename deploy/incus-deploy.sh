#!/usr/bin/env bash
# Deploy one immutable hackOS image set on a Docker host. The same script is
# used by the production Linux/x86_64 LXC and the ARM64 staging host.
set -Eeuo pipefail

environment="${1:-}"
image_tag="${2:-current}"
deploy_api="${3:-true}"
deploy_web="${4:-true}"
release_action="${5:-manual}"
current_mode=false

case "$environment" in
  production|staging) ;;
  *)
    echo "ERROR: environment must be production or staging" >&2
    exit 2
    ;;
esac

case "$deploy_api" in
  true|false) ;;
  *)
    echo "ERROR: API deployment flag must be true or false" >&2
    exit 2
    ;;
esac
case "$deploy_web" in
  true|false) ;;
  *)
    echo "ERROR: web deployment flag must be true or false" >&2
    exit 2
    ;;
esac

case "$release_action" in
  manual|automatic|promote|rollback) ;;
  *)
    echo "ERROR: release action must be manual, automatic, promote, or rollback" >&2
    exit 2
    ;;
esac

app_dir="${HACKOS_APP_DIR:-/opt/hackos}"
compose_file="${HACKOS_COMPOSE_FILE:-$app_dir/docker-compose.yml}"
project_name="hackos-$environment"
lock_file="${HACKOS_LOCK_FILE:-$app_dir/.deploy.lock}"
config_file="${HACKOS_CONFIG_FILE:-/etc/hackos/hackos.env}"
secrets_file="${HACKOS_SECRETS_FILE:-/etc/hackos/hackos.secrets}"
validator_file="${HACKOS_CHECK_ENV_FILE:-$app_dir/check-env.sh}"
backup_file="${HACKOS_BACKUP_FILE:-$app_dir/backup.sh}"
release_root="${HACKOS_RELEASE_DIR:-$app_dir/releases}"

if [[ "$image_tag" == current ]]; then
  current_mode=true
  if [[ ! -r "$config_file" ]]; then
    echo "ERROR: cannot resolve current image tag; configuration file is missing" >&2
    exit 1
  fi
  image_tag="$(awk -F= '$1 == "IMAGE_TAG" { value = $2 } END { print value }' "$config_file")"
fi

if [[ ! "$image_tag" =~ ^sha-[0-9a-f]{40}$ ]]; then
  echo "ERROR: image tag must match sha-<40 lowercase hex characters> (or use current)" >&2
  exit 2
fi

if [[ ! -f "$compose_file" ]]; then
  echo "ERROR: deployment Compose file is missing" >&2
  exit 1
fi

# Production uses one file; staging uses the existing pair.
compose_env_files=()
env_files=()
validator_config="$config_file"
validator_secrets="$secrets_file"
if [[ -f "$config_file" && -f "$secrets_file" ]]; then
  compose_env_files=(--env-file "$config_file" --env-file "$secrets_file")
  env_files=("$config_file" "$secrets_file")
elif [[ -f "$config_file" ]]; then
  compose_env_files=(--env-file "$config_file")
  env_files=("$config_file")
  validator_secrets="$config_file"
elif [[ -f "$secrets_file" ]]; then
  echo "ERROR: configuration file is missing; a secrets file cannot be used alone" >&2
  exit 1
else
  echo "ERROR: /etc/hackos environment files are missing from the deployment host" >&2
  exit 1
fi

require_private_file() {
  local file="$1"
  local mode

  if mode="$(stat -c '%a' "$file" 2>/dev/null)"; then
    :
  else
    mode="$(stat -f '%Lp' "$file" 2>/dev/null || true)"
  fi
  [[ "$mode" == 600 ]] || {
    echo "ERROR: secret environment file must have mode 600: $file" >&2
    exit 1
  }
}

if [[ "$validator_config" == "$validator_secrets" ]]; then
  require_private_file "$validator_config"
else
  require_private_file "$validator_secrets"
fi

if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
  echo "ERROR: Docker Compose is not available on the deployment host" >&2
  exit 1
fi
if ! command -v flock >/dev/null 2>&1; then
  echo "ERROR: flock is not available on the deployment host" >&2
  exit 1
fi

if [[ "${HACKOS_LOCK_HELD:-false}" != true ]]; then
  mkdir -p "$app_dir"
  exec 9>"$lock_file"
  if ! flock -n 9; then
    echo "ERROR: another hackOS deployment is already running" >&2
    exit 1
  fi
fi

export COMPOSE_PROJECT_NAME="$project_name"
export IMAGE_TAG="$image_tag"
# Set safe initial values so `compose ps` can inspect the currently running
# services before the partial-release tags are resolved below.
export API_IMAGE_TAG="$image_tag"
export WEB_IMAGE_TAG="$image_tag"

env_value() {
  local key="$1"
  local file entry value
  local index

  for ((index = ${#env_files[@]} - 1; index >= 0; index--)); do
    file="${env_files[index]}"
    entry="$(awk -v key="$key" '
      /^[[:space:]]*(#|$)/ { next }
      {
        line = $0
        sub(/^[[:space:]]*/, "", line)
        split(line, fields, "=")
        if (fields[1] == key) {
          sub(/^[^=]*=/, "", line)
          value = line
          found = 1
        }
      }
      END { printf "%d\t%s", found ? 1 : 0, value }
    ' "$file")"
    if [[ "${entry%%$'\t'*}" == 1 ]]; then
      value="${entry#*$'\t'}"
      value="${value#\"}"
      value="${value%\"}"
      value="${value#\'}"
      value="${value%\'}"
      printf '%s' "$value"
      return 0
    fi
  done
}

compose() {
  docker compose \
    "${compose_env_files[@]}" \
    --file "$compose_file" \
    --project-name "$project_name" \
    "$@"
}

state_file="${HACKOS_IMAGE_STATE_FILE:-$app_dir/.image-tags}"
policy_file="${HACKOS_RELEASE_POLICY_FILE:-$app_dir/.release-policy}"

state_value() {
  local key="$1"
  [[ -r "$state_file" ]] || return 0
  awk -v key="$key" '
    /^[[:space:]]*(#|$)/ { next }
    {
      line = $0
      sub(/^[[:space:]]*/, "", line)
      split(line, fields, "=")
      if (fields[1] == key) {
        sub(/^[^=]*=/, "", line)
        value = line
      }
    }
    END {
      value = value ? value : ""
      value = value ~ /^".*"$/ ? substr(value, 2, length(value) - 2) : value
      print value
    }
  ' "$state_file"
}

valid_image_tag() {
  [[ "$1" =~ ^sha-[0-9a-f]{40}$ ]]
}

running_image_tag() {
  local service="$1"
  local container_id image
  container_id="$(compose ps --quiet "$service" 2>/dev/null || true)"
  [[ -n "$container_id" ]] || return 1
  image="$(docker inspect --format '{{.Config.Image}}' "$container_id" 2>/dev/null || true)"
  if [[ "$image" =~ :((sha-)[0-9a-f]{40})$ ]]; then
    printf '%s\n' "${BASH_REMATCH[1]}"
    return 0
  fi
  return 1
}

resolve_existing_tag() {
  local service="$1"
  local key="$2"
  local fallback="$3"
  local tag

  tag="$(running_image_tag "$service" || true)"
  if valid_image_tag "$tag"; then
    printf '%s\n' "$tag"
    return 0
  fi

  tag="$(state_value "$key")"
  if valid_image_tag "$tag"; then
    printf '%s\n' "$tag"
    return 0
  fi

  tag="$(env_value "$key")"
  if valid_image_tag "$tag"; then
    printf '%s\n' "$tag"
    return 0
  fi

  if valid_image_tag "$fallback"; then
    printf '%s\n' "$fallback"
    return 0
  fi

  echo "ERROR: cannot resolve the current $service image tag" >&2
  return 1
}

if [[ "$current_mode" == true || "$deploy_api" == true ]]; then
  if [[ "$current_mode" == true ]]; then
    api_image_tag="$(resolve_existing_tag api API_IMAGE_TAG "$image_tag")"
  else
    api_image_tag="$image_tag"
  fi
else
  api_image_tag="$(resolve_existing_tag api API_IMAGE_TAG "$image_tag")"
fi

if [[ "$current_mode" == true || "$deploy_web" == true ]]; then
  if [[ "$current_mode" == true ]]; then
    web_image_tag="$(resolve_existing_tag web WEB_IMAGE_TAG "$image_tag")"
  else
    web_image_tag="$image_tag"
  fi
else
  web_image_tag="$(resolve_existing_tag web WEB_IMAGE_TAG "$image_tag")"
fi

export API_IMAGE_TAG="$api_image_tag"
export WEB_IMAGE_TAG="$web_image_tag"

# The release that is serving traffic now, captured before anything is
# replaced, so a release that fails to start can be undone (#1276).
previous_api_tag="$(running_image_tag api || state_value API_IMAGE_TAG || true)"
previous_web_tag="$(running_image_tag web || state_value WEB_IMAGE_TAG || true)"

run_compose() {
  local description="$1"
  shift
  local output_file line secret
  output_file="$(mktemp)"

  if ! compose "$@" >"$output_file" 2>&1; then
    # Compose's MinIO helper is the only source of the concrete bootstrap
    # error (credentials, bucket, policy, or network). Keep that diagnostic in
    # CI while replacing every configured storage credential before logging.
    echo "---- $description diagnostic (last 80 lines) ----" >&2
    while IFS= read -r line; do
      for secret in \
        "$(env_value MINIO_ROOT_USER)" \
        "$(env_value MINIO_ROOT_PASSWORD)" \
        "$(env_value S3_ACCESS_KEY)" \
        "$(env_value S3_SECRET_KEY)"; do
        [[ -n "$secret" ]] && line="${line//"$secret"/[REDACTED]}"
      done
      echo "$line" >&2
    done < <(tail -n 80 "$output_file")
    echo "---- end $description diagnostic ----" >&2
    rm -f "$output_file"
    echo "ERROR: $description failed" >&2
    return 1
  fi

  rm -f "$output_file"
  echo "OK: $description"
}

phase() {
  printf '\n==> %s\n' "$1"
}

verify_pulled_image_revision() {
  local service="$1" tag="$2" image expected_revision revision

  case "$service" in
    api) image="ghcr.io/danicallero/hackos-api:$tag" ;;
    web) image="ghcr.io/danicallero/hackos-web:$tag" ;;
    render) image="ghcr.io/danicallero/hackos-render:$tag" ;;
    *)
      echo "ERROR: cannot verify unknown image service: $service" >&2
      exit 1
      ;;
  esac
  expected_revision="${tag#sha-}"
  revision="$(docker image inspect --format '{{ index .Config.Labels "org.opencontainers.image.revision" }}' "$image" 2>/dev/null || true)"
  if [[ "$revision" != "$expected_revision" ]]; then
    echo "ERROR: pulled $service image does not match requested release $tag" >&2
    exit 1
  fi
  echo "OK: pulled $service image revision matches $tag"
}

if [[ ! -x "$validator_file" ]]; then
  echo "ERROR: deployment environment validator is missing or not executable" >&2
  exit 1
fi
validator_output="$(mktemp)"
if ! "$validator_file" "$validator_config" "$validator_secrets" "$image_tag" "$api_image_tag" "$web_image_tag" >"$validator_output" 2>&1; then
  rm -f "$validator_output"
  echo "ERROR: deployment environment validation failed" >&2
  exit 1
fi
rm -f "$validator_output"
echo "OK: deployment environment validated"

data_dir="$(env_value HACKOS_DATA_DIR)"
data_dir="${data_dir:-/mnt/data}"
if [[ "$data_dir" != /* || "$data_dir" == "/" || "$data_dir" == *$'\n'* || "$data_dir" == *$'\r'* ]]; then
  echo "ERROR: HACKOS_DATA_DIR must be an absolute path other than /" >&2
  exit 1
fi
if [[ "$environment" == production ]]; then
  if ! command -v mountpoint >/dev/null 2>&1 || ! mountpoint -q "$data_dir"; then
    echo "ERROR: production data path is not a mounted persistent volume: $data_dir" >&2
    exit 1
  fi
fi
mkdir -p "$data_dir/postgres" "$data_dir/minio"

release_dir="$release_root/$image_tag"
mkdir -p "$release_dir"
install -m 0644 "$compose_file" "$release_dir/docker-compose.yml"
install -m 0700 "$validator_file" "$release_dir/check-env.sh"
install -m 0700 "${BASH_SOURCE[0]}" "$release_dir/deploy.sh"
if [[ -f "$backup_file" ]]; then
  install -m 0700 "$backup_file" "$release_dir/backup.sh"
fi
printf 'environment=%s\nimage_tag=%s\ndeployed_at=%s\n' \
  "$environment" \
  "$image_tag" \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >"$release_dir/metadata"
printf 'api_image_tag=%s\nweb_image_tag=%s\n' \
  "$api_image_tag" \
  "$web_image_tag" >>"$release_dir/metadata"
chmod 0640 "$release_dir/metadata"

wait_for_health() {
  local service="$1"
  wait_for_container_health "$service" ""
}

# Wait for one container of a service, or for the service's only container
# when no id is given. A rolling deploy briefly runs two replicas, so it waits
# for the new one by id (#1327).
wait_for_container_health() {
  local service="$1" wanted_id="$2"
  local container_id status state attempt

  echo "WAIT: healthcheck $service"
  for attempt in {1..60}; do
    container_id="$wanted_id"
    [[ -n "$container_id" ]] || container_id="$(compose ps --quiet "$service" 2>/dev/null | sed -n '1p' || true)"
    if [[ -n "$container_id" ]]; then
      status="$(docker inspect --format '{{.State.Health.Status}}' "$container_id" 2>/dev/null || true)"
      # A crash-looping container never reaches "unhealthy"; stop waiting as soon
      # as it is restarting or has exited.
      state="$(docker inspect --format '{{.State.Status}}' "$container_id" 2>/dev/null || true)"
      case "$state" in
        restarting|exited|dead)
          echo "ERROR: $service container is $state" >&2
          return 1
          ;;
      esac
      case "$status" in
        healthy)
          echo "OK: healthcheck $service"
          return 0
          ;;
        unhealthy)
          echo "ERROR: healthcheck $service reported unhealthy" >&2
          return 1
          ;;
      esac
    fi
    sleep 2
  done

  echo "ERROR: healthcheck $service timed out" >&2
  return 1
}

# Every container of a service, running or not, one id per line.
service_containers() {
  compose ps --all --quiet "$1" 2>/dev/null || true
}

# Replace a service's containers without downtime (#1327). The new replica
# starts beside the old one; the proxy service discovers it as soon as it
# listens. Only once it is healthy is the old replica stopped: it stops
# listening, finishes in-flight work within its stop_grace_period and exits.
# A replica that never becomes healthy is removed while the old one keeps
# serving, so a broken release never takes traffic away.
roll_service() {
  local service="$1"
  local old_ids new_ids count

  old_ids="$(service_containers "$service")"
  count="$(grep -c . <<<"$old_ids" || true)"
  echo "ROLL: starting a new $service replica beside $count running"
  if ! run_compose "start new $service replica" up --detach --no-deps --no-recreate --pull never \
    --scale "$service=$((count + 1))" "$service"; then
    remove_new_replicas "$service" "$old_ids"
    return 1
  fi
  new_ids="$(service_containers "$service" | grep -vxF -f <(printf '%s\n' "$old_ids") || true)"
  if [[ "$(grep -c . <<<"$new_ids" || true)" != 1 ]]; then
    echo "ERROR: expected exactly one new $service replica" >&2
    remove_new_replicas "$service" "$old_ids"
    return 1
  fi
  if ! wait_for_container_health "$service" "$new_ids"; then
    remove_new_replicas "$service" "$old_ids"
    return 1
  fi
  if [[ -n "$old_ids" ]]; then
    echo "DRAIN: stopping the previous $service replica"
    # docker stop honors each container's stop_grace_period.
    # shellcheck disable=SC2086
    docker stop $old_ids >/dev/null
    # shellcheck disable=SC2086
    docker rm $old_ids >/dev/null
  fi
  echo "OK: $service replaced without downtime"
}

remove_new_replicas() {
  local service="$1" old_ids="$2" id
  while IFS= read -r id; do
    [[ -n "$id" ]] || continue
    echo "ROLLBACK: removing the new $service replica; the previous one keeps serving" >&2
    docker rm --force "$id" >/dev/null 2>&1 || true
  done < <(service_containers "$service" | grep -vxF -f <(printf '%s\n' "$old_ids") || true)
}

# Whether a service's containers already match the Compose definition, so a
# release that does not select it can still adopt a Compose change.
service_config_current() {
  local service="$1" expected id actual found=false
  expected="$(compose config --hash "$service" 2>/dev/null | awk '{ print $2 }')"
  [[ -n "$expected" ]] || return 1
  while IFS= read -r id; do
    [[ -n "$id" ]] || continue
    found=true
    actual="$(docker inspect --format '{{ index .Config.Labels "com.docker.compose.config-hash" }}' "$id" 2>/dev/null || true)"
    [[ "$actual" == "$expected" ]] || return 1
  done < <(service_containers "$service")
  [[ "$found" == true ]]
}

# The proxy service owns the published ports. Until it runs, api and web still
# publish them directly, and the first release with the proxy has to move the
# ports once with a short interruption (deploy/README.md).
proxy_running() {
  [[ -n "$(compose ps --status running --quiet proxy 2>/dev/null || true)" ]]
}

rolling=false
rolled_services=()

# Put the previous release back after a failed rollout and fail the deployment
# either way. The previous images are already on the host, so nothing is pulled.
# Migrations that already ran stay applied: the runner lets an older image start
# on a ledger that holds newer migrations, and releases keep schema changes
# backward compatible with the release before them. A release that cannot takes
# the planned stop below, which has its own way back.
rollback_and_fail() {
  local reason="$1"
  local restored=true service previous tag_variable

  echo "ERROR: $reason" >&2
  set +e
  if [[ "$rolling" == true ]]; then
    # The service that failed was never switched; undo the ones that were.
    for service in ${rolled_services[@]+"${rolled_services[@]}"}; do
      case "$service" in
        web) previous="$previous_web_tag" tag_variable=WEB_IMAGE_TAG ;;
        *) previous="$previous_api_tag" tag_variable=API_IMAGE_TAG ;;
      esac
      if valid_image_tag "$previous"; then
        echo "ROLLBACK: rolling $service back to $previous" >&2
        export "$tag_variable=$previous"
        roll_service "$service" || restored=false
      else
        echo "ROLLBACK: no previous $service release is known" >&2
        restored=false
      fi
    done
  elif [[ "$deploy_api" == true ]] && valid_image_tag "$previous_api_tag"; then
    echo "ROLLBACK: restoring API and worker $previous_api_tag" >&2
    export API_IMAGE_TAG="$previous_api_tag"
    if compose up --detach --no-deps --force-recreate --pull never api worker >/dev/null 2>&1 \
      && wait_for_health api && wait_for_health worker; then
      echo "ROLLBACK: API and worker are healthy on $previous_api_tag" >&2
    else
      restored=false
    fi
  elif [[ "$deploy_api" == true ]]; then
    echo "ROLLBACK: no previous API release is known" >&2
    restored=false
  fi
  if [[ "$rolling" != true && "$deploy_web" == true ]] && valid_image_tag "$previous_web_tag"; then
    echo "ROLLBACK: restoring web $previous_web_tag" >&2
    export WEB_IMAGE_TAG="$previous_web_tag"
    if compose up --detach --no-deps --force-recreate --pull never web >/dev/null 2>&1 \
      && wait_for_health web; then
      echo "ROLLBACK: web is healthy on $previous_web_tag" >&2
    else
      restored=false
    fi
  fi
  if [[ "$rolling" != true ]]; then
    # The restored containers no longer publish ports themselves.
    if compose up --detach --no-deps proxy >/dev/null 2>&1 && wait_for_health proxy; then
      echo "ROLLBACK: proxy is serving the restored release" >&2
    else
      restored=false
    fi
  fi
  if [[ "$restored" == true ]]; then
    echo "ERROR: $image_tag was rolled back; the previous release is serving traffic" >&2
    hold_after_failed_release
  else
    echo "ERROR: rollback did not restore a healthy release; manual intervention required" >&2
  fi
  exit 1
}

# Production's five-minute updater retries any newer release on its own. After a
# failed release hold it at the release that is serving, so the same broken
# tag is not rebuilt, migrated and rolled back every tick. A newer release is
# promoted explicitly once it is fixed.
hold_after_failed_release() {
  [[ "$environment" == production ]] || return 0
  local held="${previous_api_tag:-$previous_web_tag}" policy_tmp
  valid_image_tag "$held" || return 0
  policy_tmp="$(mktemp "${policy_file}.XXXXXX")"
  printf 'mode=hold\ntag=%s\nreason=failed-release:%s\nupdated_at=%s\n' \
    "$held" \
    "$image_tag" \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >"$policy_tmp"
  chmod 0600 "$policy_tmp"
  mv -f "$policy_tmp" "$policy_file"
  echo "OK: production release hold recorded at $held after failed $image_tag" >&2
}

# --- planned stop (#2092) -----------------------------------------------------
# A migration with a file in db/planned-stops of the API image leaves a schema
# the previous release cannot use. It never runs beside a serving release: users
# get the maintenance screen, API and worker stop, the database is dumped, the
# migration runs and only then the new release starts. Anything that fails puts
# back the schema and the release that were there.
maintenance_file="$data_dir/maintenance/state.json"
planned_stop_root="$app_dir/planned-stops"
planned_stop_marker="$app_dir/.planned-stop"
drain_seconds="${HACKOS_DRAIN_SECONDS:-10}"
planned_forward=()
planned_back=()
stopped_ids=()
planned_stop_done=false
planned_stop_dump=""

psql_live() {
  # shellcheck disable=SC2016
  compose exec -T postgres sh -c \
    'PGPASSWORD="$POSTGRES_PASSWORD" exec psql -X -qAt -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" "$@"' \
    psql "$@"
}

# Runs a shell command in the API image of a release that is already on the host.
in_api_image() { # release tag, command
  docker run --rm --pull never --network none --entrypoint sh \
    "ghcr.io/danicallero/hackos-api:$1" -c "$2" </dev/null
}

planned_stop_names() {
  in_api_image "$1" 'for f in db/planned-stops/*.undo.sql; do [ ! -e "$f" ] || basename "$f" .undo.sql; done'
}

migration_applied() {
  [[ "$(psql_live -c "SELECT count(*) FROM public._migrations WHERE name = '$1.sql'" </dev/null)" == 1 ]]
}

# Which migrations of this kind the selected release adds, and which ones the
# database has that the selected release does not know.
plan_schema_change() {
  local names name kind present
  if [[ -e "$planned_stop_marker" ]]; then
    # An earlier run was cut off between stopping and starting: finish the same way.
    while read -r kind name; do
      case "$kind" in
        forward) planned_forward+=("$name") ;;
        back) planned_back+=("$name") ;;
      esac
    done <"$planned_stop_marker"
  fi
  [[ "$(psql_live -c "SELECT to_regclass('public._migrations') IS NOT NULL" </dev/null)" == t ]] || return 0
  names="$(planned_stop_names "$api_image_tag")" || { echo "ERROR: cannot read the migrations of $api_image_tag" >&2; return 1; }
  while IFS= read -r name; do
    [[ "$name" =~ ^[0-9]{4}_[A-Za-z0-9_-]+$ ]] || continue
    [[ " ${planned_forward[*]-} " == *" $name "* ]] || migration_applied "$name" || planned_forward+=("$name")
  done <<<"$names"
  valid_image_tag "$previous_api_tag" && [[ "$previous_api_tag" != "$api_image_tag" ]] || return 0
  names="$(planned_stop_names "$previous_api_tag")" || { echo "ERROR: cannot read the migrations of $previous_api_tag" >&2; return 1; }
  while IFS= read -r name; do
    [[ "$name" =~ ^[0-9]{4}_[A-Za-z0-9_-]+$ ]] || continue
    present="$(in_api_image "$api_image_tag" "[ -e db/migrations/$name.sql ] && echo yes || echo no")" || return 1
    [[ "$present" == no && " ${planned_back[*]-} " != *" $name "* ]] || continue
    if migration_applied "$name"; then planned_back+=("$name"); fi
  done <<<"$names"
}

# Everything that can be refused is refused here, while the release still serves.
check_planned_stop() {
  local name report refused=false
  if [[ "$release_action" == automatic ]]; then
    echo "ERROR: $image_tag needs a planned stop; deploy it by hand at a quiet moment (deploy/README.md)" >&2
    return 1
  fi
  if ((${#planned_back[@]})) && [[ "$release_action" != rollback ]]; then
    echo "ERROR: $image_tag cannot use this database: it is older than ${planned_back[*]}" >&2
    echo "ERROR: to go back and keep the data, repeat it with the release action rollback" >&2
    return 1
  fi
  if [[ -e "$maintenance_file" && ! -e "$planned_stop_marker" ]]; then
    echo "ERROR: a maintenance lock is already on; see backup.sh $environment status" >&2
    return 1
  fi
  if ! proxy_running; then
    echo "ERROR: a planned stop needs the deployment proxy running" >&2
    return 1
  fi
  # Docker creates a missing bind mount as root, and staging does not deploy as root.
  local dir="$data_dir/maintenance" probe
  if ! { install -d -m 755 "$dir" && probe="$(mktemp "$dir/.state.XXXXXX")" && rm -f "$probe"; }; then
    echo "ERROR: $(id -un) cannot write in $dir, so there would be no maintenance screen; nothing was stopped" >&2
    return 1
  fi
  for name in ${planned_forward[@]+"${planned_forward[@]}"}; do
    if migration_applied "$name"; then continue; fi
    if ! report="$(in_api_image "$api_image_tag" "cat db/planned-stops/$name.check.sql" | psql_live)"; then
      echo "ERROR: the check of $name could not run" >&2
      return 1
    fi
    printf '%s\n' "$report" | sed "s/^/CHECK $name: /"
    if grep -q '^STOP' <<<"$report"; then refused=true; fi
    grep -q '^RESULT' <<<"$report" || refused=true
  done
  if [[ "$refused" == true ]]; then
    echo "ERROR: the database is not ready for $image_tag; nothing was stopped or changed" >&2
    return 1
  fi
}

write_maintenance() {
  local tmp
  install -d -m 755 "$data_dir/maintenance"
  tmp="$(mktemp "$data_dir/maintenance/.state.XXXXXX")"
  printf '{"phase":"%s","restoreId":"","startedAt":"%s","etaAt":""}\n' \
    "$1" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >"$tmp"
  chmod 644 "$tmp"
  mv -f "$tmp" "$maintenance_file"
}

dump_database() {
  install -d -m 700 "$planned_stop_root"
  planned_stop_dump="$planned_stop_root/$(date -u +%Y%m%dT%H%M%SZ)-before-$image_tag.dump"
  # shellcheck disable=SC2016
  if ! (umask 077 && compose exec -T postgres sh -c \
      'PGPASSWORD="$POSTGRES_PASSWORD" exec pg_dump --format=custom --no-owner --no-acl --username "$POSTGRES_USER" --dbname "$POSTGRES_DB"' \
      </dev/null >"$planned_stop_dump") \
    || ! compose exec -T postgres pg_restore --list <"$planned_stop_dump" | grep 'TABLE DATA public _migrations' >/dev/null; then
    echo "ERROR: the database could not be dumped" >&2
    rm -f "$planned_stop_dump"
    return 1
  fi
  echo "OK: database dumped to $planned_stop_dump"
}

migrate_stopped() { # release tag
  API_IMAGE_TAG="$1" run_compose "migrate database with the services stopped" \
    run --rm --no-deps -e PGOPTIONS='-c hackos.services_stopped=on' migrate
}

undo_migration() { # release tag that has the file, migration
  local sql
  sql="$(in_api_image "$1" "cat db/planned-stops/$2.undo.sql")" && [[ -n "$sql" ]] || return 1
  psql_live --single-transaction --file=- <<<"$sql" >/dev/null || return 1
  echo "OK: went back from $2"
}

start_release() { # release tag
  API_IMAGE_TAG="$1" run_compose "start api and worker $1" up --detach --no-deps --force-recreate --pull never \
    --scale api=1 --scale worker=1 api worker \
    && wait_for_health api && wait_for_health worker
}

# Runs on any exit between stopping and the end, a lost connection included.
abort_planned_stop() {
  local name restored=true schema_moved=false
  trap - EXIT
  trap '' HUP INT TERM
  # A signal can arrive while a command's output goes to a file.
  exec >&7 2>&8
  set +e
  echo "ERROR: the planned stop failed; putting back what was there" >&2
  for name in ${planned_forward[@]+"${planned_forward[@]}"}; do
    if migration_applied "$name"; then
      schema_moved=true
      docker stop $(service_containers worker) $(service_containers api) >/dev/null 2>&1
      undo_migration "$api_image_tag" "$name" || restored=false
    fi
  done
  for name in ${planned_back[@]+"${planned_back[@]}"}; do
    if ! migration_applied "$name"; then
      schema_moved=true
      docker stop $(service_containers worker) $(service_containers api) >/dev/null 2>&1
      migrate_stopped "$previous_api_tag" || restored=false
    fi
  done
  if [[ "$restored" == true ]]; then
    if [[ "$schema_moved" == false && "$containers_replaced" == false ]] && ((${#stopped_ids[@]})); then
      docker start "${stopped_ids[@]}" >/dev/null && wait_for_health api && wait_for_health worker || restored=false
    elif valid_image_tag "$previous_api_tag"; then
      start_release "$previous_api_tag" || restored=false
    else
      restored=false
    fi
  fi
  if [[ "$restored" == true ]]; then
    rm -f "$maintenance_file" "$planned_stop_marker"
    echo "ERROR: $image_tag was not deployed; the previous release is serving traffic on its own schema" >&2
    hold_after_failed_release
  else
    write_maintenance failed
    echo "ERROR: the previous release could not be put back; users see the maintenance screen" >&2
    echo "ERROR: the database before the change is in ${planned_stop_dump:-the last backup}; see deploy/README.md" >&2
  fi
  exit 1
}

planned_stop() {
  local name id started stopped
  containers_replaced=false
  started="$(date +%s)"
  phase "Planned stop: ${planned_forward[*]-}${planned_back[*]:+ back from ${planned_back[*]}}"
  : >"$planned_stop_marker"
  for name in ${planned_forward[@]+"${planned_forward[@]}"}; do echo "forward $name" >>"$planned_stop_marker"; done
  for name in ${planned_back[@]+"${planned_back[@]}"}; do echo "back $name" >>"$planned_stop_marker"; done
  exec 7>&1 8>&2
  trap abort_planned_stop EXIT
  trap 'exit 1' HUP INT TERM
  trap '' PIPE
  write_maintenance draining
  echo "DRAIN: maintenance screen on; waiting ${drain_seconds}s"
  sleep "$drain_seconds"
  while IFS= read -r id; do
    [[ -z "$id" ]] || stopped_ids+=("$id")
  done < <(service_containers worker; service_containers api)
  stopped="$(date +%s)"
  if ((${#stopped_ids[@]})); then docker stop "${stopped_ids[@]}" >/dev/null; fi
  echo "OK: API and worker stopped"
  write_maintenance restoring
  dump_database
  for name in ${planned_back[@]+"${planned_back[@]}"}; do
    if migration_applied "$name"; then undo_migration "$previous_api_tag" "$name"; fi
  done
  migrate_stopped "$api_image_tag"
  write_maintenance verifying
  containers_replaced=true
  start_release "$api_image_tag"
  trap - EXIT HUP INT TERM PIPE
  write_image_state "$api_image_tag" "${previous_web_tag:-$web_image_tag}"
  rm -f "$maintenance_file" "$planned_stop_marker"
  # From here on the old API cannot come back beside this schema.
  previous_api_tag="$api_image_tag"
  planned_stop_done=true
  echo "OK: API and worker run $api_image_tag; stopped for $(($(date +%s) - stopped))s, maintenance screen for $(($(date +%s) - started))s"
}

write_image_state() { # api tag, web tag
  local state_tmp
  state_tmp="$(mktemp "${state_file}.XXXXXX")"
  printf 'API_IMAGE_TAG=%s\nWEB_IMAGE_TAG=%s\n' "$1" "$2" >"$state_tmp"
  chmod 0600 "$state_tmp"
  mv -f "$state_tmp" "$state_file"
}

echo "Deploying hackOS $environment ($image_tag)"
phase "Checking deployment configuration"
run_compose "validate Compose" config --quiet
phase "Refreshing selected immutable images from GHCR"
pull_targets=()
if [[ "$deploy_api" == true ]]; then
  # These three services share the immutable API image. Do not refresh the
  # infrastructure images here: staging keeps its healthy datastore images and
  # a registry outage there must not block an application-only release.
  pull_targets+=(api worker migrate)
fi
if [[ "$deploy_web" == true ]]; then
  pull_targets+=(web)
fi
if ((${#pull_targets[@]})); then
  pull_output="$(mktemp)"
  if ! compose pull --policy always "${pull_targets[@]}" >"$pull_output" 2>&1; then
    echo "ERROR: pull pinned images failed" >&2
    cat "$pull_output" >&2
    rm -f "$pull_output"
    exit 1
  fi
  rm -f "$pull_output"
  echo "OK: pull pinned images"
else
  echo "OK: no application images selected for refresh"
fi
if [[ "$deploy_api" == true ]]; then
  verify_pulled_image_revision api "$api_image_tag"
fi
if [[ "$deploy_web" == true ]]; then
  verify_pulled_image_revision web "$web_image_tag"
fi
phase "Starting database, queue, and object storage"
run_compose "initialize container-local metrics reader" run --rm --no-deps metrics-init
run_compose "start datastores" up --detach postgres valkey minio
wait_for_health postgres
wait_for_health valkey
wait_for_health minio
phase "Checking object storage"
run_compose "initialize object storage" run --rm --no-deps minio-init
needs_planned_stop=false
if [[ "$deploy_api" == true ]]; then
  phase "Checking whether the release needs a planned stop"
  plan_schema_change
  if ((${#planned_forward[@]} + ${#planned_back[@]})) || [[ -e "$planned_stop_marker" ]]; then
    needs_planned_stop=true
    check_planned_stop
  else
    echo "OK: no planned stop needed"
  fi
fi
if [[ "$deploy_api" == true && "$(env_value BACKUPS_ENABLED)" == true ]]; then
  if [[ ! -x "$backup_file" ]]; then
    echo "ERROR: Backups are enabled but $backup_file is missing" >&2
    exit 1
  fi
  echo "BACKUP: creating S3 backup before migration"
  HACKOS_LOCK_HELD=true "$backup_file" "$environment"
fi
if [[ "$needs_planned_stop" == true ]]; then
  planned_stop
elif [[ "$deploy_api" == true ]]; then
  phase "Applying database migrations"
  run_compose "migrate database" run --rm --no-deps migrate
fi

if proxy_running; then
  rolling=true
fi

if [[ "$rolling" == true ]]; then
  # Zero-downtime path (#1327). The worker goes first so the new API never
  # enqueues work for a worker older than itself; the old replica of each
  # service keeps serving until its successor is healthy.
  phase "Refreshing the deployment proxy"
  run_compose "refresh deployment proxy" up --detach --no-deps proxy || rollback_and_fail "deployment proxy could not start"
  wait_for_health proxy || rollback_and_fail "deployment proxy did not become healthy"
  for service in worker api web; do
    selected=false
    case "$service" in
      web) [[ "$deploy_web" == true ]] && selected=true ;;
      *) [[ "$deploy_api" == true ]] && selected=true ;;
    esac
    if [[ "$planned_stop_done" == true && "$service" != web ]]; then
      echo "SKIP: $service already runs this release"
      continue
    fi
    if [[ "$selected" != true ]] && service_config_current "$service"; then
      echo "SKIP: $service unchanged"
      continue
    fi
    phase "Rolling $service"
    roll_service "$service" || rollback_and_fail "$service did not become healthy on this release"
    rolled_services+=("$service")
  done
else
  # One-time move of the published ports from api/web to the proxy service.
  phase "Moving published ports to the deployment proxy (one-time)"
  if ! run_compose "recreate api, worker and web" up --detach --no-deps --force-recreate --pull never api worker web; then
    rollback_and_fail "application services could not be recreated for $image_tag"
  fi
  run_compose "start deployment proxy" up --detach --no-deps proxy || rollback_and_fail "deployment proxy could not start"
  wait_for_health api || rollback_and_fail "API did not become healthy on $api_image_tag"
  wait_for_health worker || rollback_and_fail "worker did not become healthy on $api_image_tag"
  wait_for_health web || rollback_and_fail "web did not become healthy on $web_image_tag"
  wait_for_health proxy || rollback_and_fail "deployment proxy did not become healthy"
fi

write_image_state "$api_image_tag" "$web_image_tag"

# A successful operator-selected SHA is a deliberate rollback/pin. The
# production auto-updater must not immediately promote the newer GitHub
# release on its next five-minute tick. Promoting `latest` explicitly clears
# the hold; automated deployments never mutate it.
if [[ "$environment" == production ]]; then
  case "$release_action" in
    rollback)
      policy_tmp="$(mktemp "${policy_file}.XXXXXX")"
      printf 'mode=hold\ntag=%s\nreason=manual-rollback\nupdated_at=%s\n' \
        "$image_tag" \
        "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >"$policy_tmp"
      chmod 0600 "$policy_tmp"
      mv -f "$policy_tmp" "$policy_file"
      echo "OK: production release hold recorded at $image_tag"
      ;;
    promote)
      rm -f "$policy_file"
      echo "OK: production release hold cleared"
      ;;
  esac
fi

# Optional (#1420): only where COMPOSE_PROFILES turns it on. It goes last, with the release
# already serving and recorded, and a failure keeps the release: nobody waits for a campaign
# image, and exiting non-zero would make the production updater deploy again every tick.
deploy_render_worker() {
  phase "Updating the render worker"
  run_compose "pull render worker" pull --policy missing render || return 1
  (verify_pulled_image_revision render "$api_image_tag") || return 1
  run_compose "start render worker" up --detach --no-deps --pull never render || return 1
  wait_for_health render
}
# Not a pipe: `grep -q` leaves at the first match and pipefail then reports the writer's SIGPIPE.
if grep -Fxq render <<<"$(compose config --services 2>/dev/null)" && ! deploy_render_worker; then
  echo "ERROR: the render worker is not running on $api_image_tag; the rest of the release is" >&2
fi
echo "OK: hackOS $environment deployed"
