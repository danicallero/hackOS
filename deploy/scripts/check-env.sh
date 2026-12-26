#!/usr/bin/env bash
# Validate the flat env files used by the multi-architecture Compose runtime.
#
# Usage:
#   ./deploy/scripts/check-env.sh [config-file] [secrets-file] [image-tag]
#     [api-image-tag] [web-image-tag]
#
# Production uses one file; staging uses the existing pair.

set -euo pipefail

CONFIG_FILE="${1:-/etc/hackos/hackos.env}"
if [[ $# -ge 2 && -n "${2:-}" ]]; then
  SECRETS_FILE="$2"
elif [[ -r /etc/hackos/hackos.secrets ]]; then
  SECRETS_FILE=/etc/hackos/hackos.secrets
else
  SECRETS_FILE="$CONFIG_FILE"
fi
IMAGE_TAG_OVERRIDE="${3:-}"
API_IMAGE_TAG_OVERRIDE="${4:-}"
WEB_IMAGE_TAG_OVERRIDE="${5:-}"

die() {
  printf 'check-env: %s\n' "$1" >&2
  exit 1
}

[[ -r "$CONFIG_FILE" ]] || die "configuration file is not readable: $CONFIG_FILE"
[[ -r "$SECRETS_FILE" ]] || die "secrets file is not readable: $SECRETS_FILE"

if [[ "$CONFIG_FILE" == "$SECRETS_FILE" ]]; then
  secret_mode="$(stat -c '%a' "$SECRETS_FILE" 2>/dev/null || stat -f '%Lp' "$SECRETS_FILE")"
  [[ "$secret_mode" == 600 ]] || die "combined environment file must have mode 600: $SECRETS_FILE"
else
  secret_mode="$(stat -c '%a' "$SECRETS_FILE" 2>/dev/null || stat -f '%Lp' "$SECRETS_FILE")"
  [[ "$secret_mode" == 600 ]] || die "secrets file must have mode 600: $SECRETS_FILE"
fi

has_key() {
  local key="$1"
  local file="$2"
  awk -v key="$key" '
    /^[[:space:]]*(#|$)/ { next }
    {
      line = $0
      sub(/^[[:space:]]*/, "", line)
      split(line, fields, "=")
      if (fields[1] == key) found = 1
    }
    END { exit found ? 0 : 1 }
  ' "$file"
}

value_in_file() {
  local key="$1"
  local file="$2"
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
      if (value != "") print value
    }
  ' "$file"
}

# The second file wins when the split contract is used.
value() {
  local key="$1"
  local result=""
  if [[ "$key" == IMAGE_TAG && -n "$IMAGE_TAG_OVERRIDE" ]]; then
    printf '%s' "$IMAGE_TAG_OVERRIDE"
    return 0
  fi
  if [[ "$key" == API_IMAGE_TAG && -n "$API_IMAGE_TAG_OVERRIDE" ]]; then
    printf '%s' "$API_IMAGE_TAG_OVERRIDE"
    return 0
  fi
  if [[ "$key" == WEB_IMAGE_TAG && -n "$WEB_IMAGE_TAG_OVERRIDE" ]]; then
    printf '%s' "$WEB_IMAGE_TAG_OVERRIDE"
    return 0
  fi
  if has_key "$key" "$SECRETS_FILE"; then
    result="$(value_in_file "$key" "$SECRETS_FILE")"
  elif has_key "$key" "$CONFIG_FILE"; then
    result="$(value_in_file "$key" "$CONFIG_FILE")"
  fi
  result="${result#\"}"
  result="${result%\"}"
  printf '%s' "$result"
}

require_value() {
  local key="$1"
  local result
  result="$(value "$key")"
  [[ -n "$result" ]] || die "$key is missing or empty"
  [[ "$result" != *CHANGE_ME* ]] || die "$key still contains CHANGE_ME"
  [[ "$result" != *REPLACE_WITH* ]] || die "$key still contains REPLACE_WITH"
  printf '%s' "$result"
}

api_domain="$(require_value API_DOMAIN)"
web_domain="$(require_value WEB_DOMAIN)"
image_tag="$(require_value IMAGE_TAG)"
api_image_tag="$(value API_IMAGE_TAG)"
api_image_tag="${api_image_tag:-$image_tag}"
web_image_tag="$(value WEB_IMAGE_TAG)"
web_image_tag="${web_image_tag:-$image_tag}"
cors_origins="$(require_value CORS_ORIGINS)"
hackos_data_dir="$(value HACKOS_DATA_DIR)"
hackos_data_dir="${hackos_data_dir:-/mnt/data}"
mail_provider="$(value MAIL_PROVIDER)"
mail_provider="${mail_provider:-smtp}"
mail_from="$(require_value MAIL_FROM_ADDRESS)"
smtp_secure="$(value SMTP_SECURE)"
smtp_secure="${smtp_secure:-false}"
smtp_tls_servername="$(value SMTP_TLS_SERVERNAME)"
smtp_require_tls="$(value SMTP_REQUIRE_TLS)"
smtp_require_tls="${smtp_require_tls:-true}"

[[ "$api_domain" =~ ^[A-Za-z0-9.-]+$ ]] || die 'API_DOMAIN must be a hostname, without a scheme or path'
[[ "$web_domain" =~ ^[A-Za-z0-9.-]+$ ]] || die 'WEB_DOMAIN must be a hostname, without a scheme or path'
[[ "$image_tag" =~ ^sha-[0-9a-f]{40}$ ]] || die 'IMAGE_TAG must match sha-<40 lowercase hexadecimal characters>'
[[ "$image_tag" != sha-0000000000000000000000000000000000000000 ]] || die 'IMAGE_TAG must identify a real commit'
[[ "$api_image_tag" =~ ^sha-[0-9a-f]{40}$ ]] || die 'API_IMAGE_TAG must match sha-<40 lowercase hexadecimal characters>'
[[ "$api_image_tag" != sha-0000000000000000000000000000000000000000 ]] || die 'API_IMAGE_TAG must identify a real commit'
[[ "$web_image_tag" =~ ^sha-[0-9a-f]{40}$ ]] || die 'WEB_IMAGE_TAG must match sha-<40 lowercase hexadecimal characters>'
[[ "$web_image_tag" != sha-0000000000000000000000000000000000000000 ]] || die 'WEB_IMAGE_TAG must identify a real commit'
[[ "$hackos_data_dir" == /* && "$hackos_data_dir" != "/" ]] || die 'HACKOS_DATA_DIR must be an absolute path other than /'
[[ "$hackos_data_dir" != *$'\n'* && "$hackos_data_dir" != *$'\r'* ]] || die 'HACKOS_DATA_DIR contains a newline'
case ",${cors_origins}," in
  *,"https://${web_domain}",*) ;;
  *) die "CORS_ORIGINS must include https://${web_domain}" ;;
esac
[[ "$mail_from" == *@*.* ]] || die 'MAIL_FROM_ADDRESS must be an email address'

[[ "$mail_provider" == smtp ]] || die 'MAIL_PROVIDER must be smtp'
require_value SMTP_HOST >/dev/null
if [[ -n "$smtp_tls_servername" && ! "$smtp_tls_servername" =~ ^[A-Za-z0-9.-]+$ ]]; then
  die 'SMTP_TLS_SERVERNAME must be a hostname, without a scheme or path'
fi
ses_events_topic="$(value MAIL_SES_EVENTS_TOPIC_ARN)"
if [[ -n "$ses_events_topic" ]]; then
  [[ "$ses_events_topic" =~ ^arn:aws:sns:[a-z0-9-]+:[0-9]{12}:[A-Za-z0-9_-]+$ ]] || die 'MAIL_SES_EVENTS_TOPIC_ARN must be the ARN of a standard SNS topic'
  require_value MAIL_SES_CONFIGURATION_SET >/dev/null
fi
case "$smtp_secure" in
  true|false) ;;
  *) die 'SMTP_SECURE must be true or false' ;;
esac
case "$smtp_require_tls" in
  true|false) ;;
  *) die 'SMTP_REQUIRE_TLS must be true or false' ;;
esac

for key in \
  POSTGRES_USER \
  POSTGRES_PASSWORD \
  POSTGRES_DB \
  VALKEY_PASSWORD \
  MINIO_ROOT_USER \
  MINIO_ROOT_PASSWORD \
  BETTER_AUTH_SECRET \
  S3_ACCESS_KEY \
  S3_SECRET_KEY; do
  require_value "$key" >/dev/null
done

# The API refuses to boot with a short or placeholder secret (#537); fail the
# deploy check first instead of leaving a crash-looping container.
auth_secret="$(value BETTER_AUTH_SECRET)"
(( ${#auth_secret} >= 32 )) || die 'BETTER_AUTH_SECRET must be at least 32 characters (openssl rand -base64 32)'

s3_public_url="$(value S3_PUBLIC_URL)"
if [[ -n "$s3_public_url" && "$s3_public_url" != https://* ]]; then
  die 'S3_PUBLIC_URL must be an https URL when configured'
fi

backups_enabled="$(value BACKUPS_ENABLED)"
backups_enabled="${backups_enabled:-false}"
backup_frequency="$(value BACKUP_FREQUENCY)"
backup_frequency="${backup_frequency:-disabled}"
case "$backups_enabled" in
  false) ;;
  true)
    s3_region="$(require_value BACKUP_S3_REGION)"
    backup_bucket="$(require_value BACKUP_S3_BUCKET)"
    backup_prefix="$(require_value BACKUP_S3_PREFIX)"
    require_value BACKUP_S3_ACCESS_KEY_ID >/dev/null
    require_value BACKUP_S3_SECRET_ACCESS_KEY >/dev/null
    [[ "$s3_region" =~ ^[a-z]{2}(-[a-z]+)+-[0-9]+$ ]] || die 'BACKUP_S3_REGION is not an AWS region name'
    [[ "$backup_bucket" =~ ^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$ ]] || die 'BACKUP_S3_BUCKET is not a valid bucket name'
    [[ "$backup_prefix" =~ ^[A-Za-z0-9][A-Za-z0-9._/-]*$ ]] || die 'BACKUP_S3_PREFIX contains unsafe characters'
    [[ "$backup_prefix" != */ && "$backup_prefix" != *..* ]] || die 'BACKUP_S3_PREFIX must not end in / or contain ..'
    ;;
  *) die 'BACKUPS_ENABLED must be true or false' ;;
esac

case "$backup_frequency" in
  disabled|daily|weekly|monthly) ;;
  *) die 'BACKUP_FREQUENCY must be disabled, daily, weekly or monthly' ;;
esac
if [[ "$backups_enabled" != true && "$backup_frequency" != disabled ]]; then
  die 'BACKUP_FREQUENCY requires BACKUPS_ENABLED=true'
fi

apple_keys=(
  APPLE_PASS_CERTIFICATE_PEM
  APPLE_PASS_KEY_PEM
  APPLE_WWDR_CERTIFICATE_PEM
)
apple_set=0
apple_missing=0
for key in "${apple_keys[@]}"; do
  if [[ -n "$(value "$key")" ]]; then
    apple_set=$((apple_set + 1))
  else
    apple_missing=$((apple_missing + 1))
  fi
done
(( apple_set == 0 || apple_missing == 0 )) || die 'Apple Wallet signing values must be complete or entirely unset'

google_keys=(
  GOOGLE_WALLET_ISSUER_ID
  GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL
  GOOGLE_WALLET_PRIVATE_KEY_PEM
)
google_set=0
google_missing=0
for key in "${google_keys[@]}"; do
  if [[ -n "$(value "$key")" ]]; then
    google_set=$((google_set + 1))
  else
    google_missing=$((google_missing + 1))
  fi
done
(( google_set == 0 || google_missing == 0 )) || die 'Google Wallet signing values must be complete or entirely unset'

apns_key_id="$(value APNS_KEY_ID)"
apns_key="$(value APNS_AUTH_KEY_P8)"
if [[ -n "$apns_key_id" || -n "$apns_key" ]]; then
  [[ -n "$apns_key_id" && -n "$apns_key" ]] || die 'APNS_KEY_ID and APNS_AUTH_KEY_P8 must be set together'
  [[ -n "$(value APPLE_TEAM_IDENTIFIER)" ]] || die 'APNS_KEY_ID requires APPLE_TEAM_IDENTIFIER'
fi

render_url="$(value RENDER_WORKER_URL)"
if [[ -n "$render_url" ]]; then
  [[ "$render_url" =~ ^https?://[^/]+$ ]] || die 'RENDER_WORKER_URL must be an origin, such as http://render:3002'
  render_secret="$(require_value RENDER_SECRET)"
  (( ${#render_secret} >= 32 )) || die 'RENDER_SECRET must be at least 32 characters (openssl rand -base64 32)'
fi

case ",$(value COMPOSE_PROFILES)," in
  *,render,*)
    require_value RENDER_WORKER_URL >/dev/null
    brand_dir="$(require_value HACKOS_BRAND_DIR)"
    [[ "$brand_dir" == /* && -d "$brand_dir" ]] || die 'HACKOS_BRAND_DIR must be the absolute path of the brand folder on this host'
    ;;
esac

if [[ -n "$(value ZERNIO_API_KEY)$(value ZERNIO_PROFILE_ID)$(value ZERNIO_WEBHOOK_SECRET)" ]]; then
  [[ -n "$(value ZERNIO_API_KEY)" && -n "$(value ZERNIO_PROFILE_ID)" ]] || die 'ZERNIO_API_KEY and ZERNIO_PROFILE_ID must be set together, and ZERNIO_WEBHOOK_SECRET needs both'
fi

printf 'check-env: configuration and secrets are valid for %s (%s)\n' "$api_domain" "$image_tag"
