import "dotenv/config";
import { z } from "zod";

const hexColor = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const walletJson = z
  .string()
  .default("{}")
  .refine((value) => {
    try {
      const parsed: unknown = JSON.parse(value);
      return parsed !== null && typeof parsed === "object" && !Array.isArray(parsed);
    } catch {
      return false;
    }
  }, "must be a JSON object");

const optionalText = z
  .string()
  .optional()
  .transform((value) => value?.trim() || undefined);

const DISCORD_API_URL = "https://discord.com/api/v10";
const ZERNIO_API_URL = "https://api.zernio.com/v2";

const DEV_AUTH_SECRET = "dev-only-secret-change-me";
const MIN_PRODUCTION_AUTH_SECRET_LENGTH = 32;

/**
 * Deploy tooling generates 32 random bytes (base64), so a shorter, placeholder or
 * single-character value is always a mistake (#537).
 */
export function unsafeProductionAuthSecret(secret: string): string | undefined {
  if (secret.trim() === "") return "is empty";
  if (secret.length < MIN_PRODUCTION_AUTH_SECRET_LENGTH) {
    return `is shorter than ${MIN_PRODUCTION_AUTH_SECRET_LENGTH} characters`;
  }
  if (secret === DEV_AUTH_SECRET || /change[-_ ]?me|dev-only|placeholder/i.test(secret)) {
    return "is a development or placeholder value";
  }
  if (new Set(secret).size < 8) return "has too little variety to be random";
  return undefined;
}

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().default(3000),
  HOST: z.string().default("0.0.0.0"),
  /** The worker process has no HTTP API, so it exposes Prometheus on its own port. */
  METRICS_PORT: z.coerce.number().int().min(1).max(65_535).default(9464),
  METRICS_HOST: z.string().default("0.0.0.0"),

  DATABASE_URL: z.string().default("postgres://hackos:hackos@localhost:5433/hackos"),
  /**
   * Postgres pool tuning (#540, #544). `DB_POOL_MAX` is per-process: api and
   * worker each hold their own pool, and every replica of each multiplies
   * it, so (api replicas × DB_POOL_MAX) + (worker replicas × DB_POOL_MAX)
   * + an operational allowance must stay under Postgres's own
   * `max_connections`, with headroom for `migrate`'s one-shot connections and
   * admin/superuser use. Raise it for
   * big-event load; see docs/operations/production-capacity.md. The production baseline is 24 per process; the
   * Compose runtime supplies it explicitly for the event-day pool budget.
   */
  DB_POOL_MAX: z.coerce.number().int().min(1).max(200).optional(),
  DB_IDLE_TIMEOUT_MS: z.coerce.number().int().nonnegative().default(30_000),
  DB_CONNECTION_TIMEOUT_MS: z.coerce.number().int().nonnegative().default(10_000),
  DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().nonnegative().default(30_000),
  DB_IDLE_IN_TRANSACTION_TIMEOUT_MS: z.coerce.number().int().nonnegative().default(30_000),
  VALKEY_URL: z.string().default("redis://localhost:6379"),
  /** Valkey Pub/Sub is instance-wide, ignoring logical databases (#897). */
  SSE_NAMESPACE: z
    .string()
    .regex(/^[A-Za-z0-9_-]+$/)
    .max(128)
    .optional(),

  BETTER_AUTH_URL: z.string().default("http://localhost:3000"),
  /**
   * Signs sessions, removal PINs, TV ids and GitHub state. The dev default is
   * rejected in production by `unsafeProductionAuthSecret` below (#537).
   */
  BETTER_AUTH_SECRET: z.string().default(DEV_AUTH_SECRET),

  /**
   * Synthetic reviewer/QA fixture credentials (H54). These are deliberately
   * unset by default: the same deployed instance must explicitly opt into the
   * fixture workspace and receive both secrets out of band. The deletion PIN
   * is accepted only for users marked is_test_account=true; real verified
   * accounts always use the one-time PIN delivered to their primary email.
   */
  REVIEW_FIXTURE_PASSWORD: z.preprocess(
    // Deploy compose files pass unset optional vars as ""; treat that as
    // absent so the optional fixture workspace does not prevent booting.
    (v) => (v === "" ? undefined : v),
    z.string().min(8).optional(),
  ),
  REVIEW_FIXTURE_DELETION_PIN: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z
      .string()
      .regex(/^\d{6}$/)
      .optional(),
  ),

  /**
   * Public origin of the web frontend. Auth emails (verification, reset) link
   * back to the API but redirect the browser here afterwards, so links land on
   * a real page instead of a raw API response. Also trusted for auth
   * (trustedOrigins). Defaults to the local Next dev server.
   */
  WEB_URL: z.string().default("http://localhost:3001"),

  S3_ENDPOINT: z.string().default("http://localhost:9000"),
  S3_ACCESS_KEY: z.string().default("hackos"),
  S3_SECRET_KEY: z.string().default("hackos-secret"),
  S3_BUCKET: z.string().default("hackos"),
  S3_REGION: z.string().default("us-east-1"),
  /**
   * Base URL objects are publicly served from. Defaults to path-style MinIO
   * (S3_ENDPOINT/S3_BUCKET); set to a CDN / public bucket host in production.
   */
  S3_PUBLIC_URL: z.string().optional(),

  /**
   * Mail transport (H52). The provider is fixed to SMTP at deploy time;
   * production can point the same adapter at Amazon SES's SMTP endpoint.
   * Defaults target the local Mailpit container (pnpm infra:up).
   */
  MAIL_PROVIDER: z.literal("smtp").default("smtp"),
  MAIL_FROM_ADDRESS: z.string().optional(),
  MAIL_FROM_NAME: z.string().default("hackOS"),
  /**
   * Sender for account emails (`auth.*` templates: verification, password
   * reset, invites, removal PIN). Defaults to MAIL_FROM_*; if only one of the
   * two addresses is set, both senders use it (H52). Production sets a
   * different subdomain so account mail and notifications build their own
   * sender reputation.
   */
  MAIL_AUTH_FROM_ADDRESS: z.string().optional(),
  MAIL_AUTH_FROM_NAME: z.string().optional(),
  MAIL_REPLY_TO: z.string().optional(),
  /** SES routes bounce/complaint events by this; other relays ignore it. */
  MAIL_SES_CONFIGURATION_SET: z.string().optional(),
  /**
   * SNS topic where SES reports deliveries, bounces and complaints (H52, #1420). Unset, hackOS
   * takes no reports and says that it has no evidence.
   */
  MAIL_SES_EVENTS_TOPIC_ARN: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z
      .string()
      .regex(/^arn:aws:sns:[a-z0-9-]+:\d{12}:[A-Za-z0-9_-]+$/)
      .optional(),
  ),
  SMTP_HOST: z.string().default("localhost"),
  /** TLS server name when the relay is reached through a private IP. */
  SMTP_TLS_SERVERNAME: z.string().optional(),
  SMTP_PORT: z.coerce.number().default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  /** `true` selects implicit TLS (SMTPS, normally port 465); otherwise use STARTTLS. */
  SMTP_SECURE: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
  SMTP_REQUIRE_TLS: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),

  /**
   * Run BullMQ workers inside the API process. Default on for dev/test;
   * in production deploys run a dedicated worker container (src/worker.ts).
   */
  WORKERS_INLINE: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),

  /**
   * Trust X-Forwarded-* headers. Enable when the API sits behind a reverse
   * proxy (Caddy) so the real client IP reaches the audit trail
   * (H53) instead of the proxy's address. Unset means on in production and off
   * elsewhere. Never enable when directly exposed.
   */
  TRUST_PROXY: z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === "" ? undefined : v === "true")),

  /**
   * Comma-separated list of allowed browser origins (the web/TV app URLs).
   * In production non-public CORS is restricted to exactly this list; in dev
   * it reflects any origin. `/api/public/*` always uses `*` without
   * credentials, so catalog consumers need no deployment configuration.
   */
  CORS_ORIGINS: z.string().default(""),

  /**
   * Custom URL scheme of the Expo mobile app (H4, H55). Native requests carry
   * no real browser Origin, so Better Auth's `expo()` plugin stamps this
   * scheme on the Origin header instead; it must be in trustedOrigins for
   * mobile sign-in to pass Better Auth's origin check.
   */
  MOBILE_APP_SCHEME: z.string().default("hackos"),
  /**
   * Oldest native build (the number in `X-HackOS-Build`) still allowed to call
   * the API (#999). Mobile requests below it, including builds that predate the
   * header, get `426 upgrade_required`. 0 disables the floor. Applies to every
   * build that does not name its platform.
   */
  MOBILE_MIN_BUILD: z.coerce.number().int().min(0).max(1_000_000).default(0),
  /**
   * Per-store minimum for builds that send `X-HackOS-Platform`: iOS and Android
   * number their builds independently, so one number cannot serve both. Unset
   * (or empty) falls back to `MOBILE_MIN_BUILD`.
   */
  MOBILE_MIN_BUILD_IOS: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce.number().int().min(0).max(1_000_000).optional(),
  ),
  MOBILE_MIN_BUILD_ANDROID: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce.number().int().min(0).max(1_000_000).optional(),
  ),

  /**
   * Directory holding the host-written `state.json` maintenance lock (#539).
   * Unset disables the gate (local dev and tests); Compose mounts it read-only.
   */
  MAINTENANCE_DIR: z.string().min(1).optional(),

  LOG_LEVEL: z.string().default("info"),
  APP_ENVIRONMENT: z.string().default("development"),
  APP_RELEASE: z.string().default(""),
  LOG_EXPO_PUSH_TICKETS: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
  LOG_EXPO_PUSH_TOKENS: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),
  /** Logs token data: temporary debugging only. */
  LOG_EXPO_PUSH_UNSAFE_DEBUG: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? undefined : v === "true")),

  /**
   * SSE connection budgets and slow-client backpressure (#540). Defaults are
   * a generous safety net (bound runaway reconnect loops / a stuck client),
   * not a tight production cap; see docs/operations/env-vars.md.
   */
  SSE_MAX_CONNECTIONS_GLOBAL: z.coerce.number().int().positive().default(2_000),
  SSE_MAX_CONNECTIONS_PER_TOPIC: z.coerce.number().int().positive().default(500),
  SSE_MAX_CONNECTIONS_PER_CLIENT: z.coerce.number().int().positive().default(20),
  /** How long a slow client has to drain a backpressured write before being disconnected. */
  SSE_WRITE_TIMEOUT_MS: z.coerce.number().int().positive().default(5_000),
  /**
   * Rolling-deploy drain (#1327): how long a stopping API replica lets
   * in-flight requests finish before closing every connection, and the window
   * over which it ends its SSE streams so clients reconnect spread out. Keep
   * the drain below the container's stop_grace_period.
   */
  SHUTDOWN_DRAIN_TIMEOUT_MS: z.coerce.number().int().positive().default(20_000),
  SSE_DRAIN_SPREAD_MS: z.coerce.number().int().nonnegative().default(5_000),
  /**
   * Longest an HTTP request may hold a request-admission slot (#1367). Past
   * it the slot is force-released once and a warning names the route and
   * lane, so a leak path cannot exhaust admission. Keep it well above the
   * slowest legitimate finite request.
   */
  REQUEST_ADMISSION_MAX_HOLD_MS: z.coerce.number().int().positive().default(300_000),
  /**
   * Longest a request may wait in the admission queue before it is answered
   * 503 with `Retry-After` (#1367), instead of holding the client until it
   * gives up. Applies to every lane.
   */
  REQUEST_ADMISSION_MAX_WAIT_MS: z.coerce.number().int().positive().default(10_000),
  /**
   * Requests admitted at once per API process (#1367). Defaults to four times
   * `DB_POOL_MAX`: requests also wait on Valkey, object storage and external
   * APIs, and the pool's lane-aware checkout gate (db/pool.ts) keeps
   * Postgres priority on its own.
   */
  REQUEST_ADMISSION_MAX_CONCURRENT: z.coerce.number().int().positive().optional(),

  /**
   * Rows claimed per outbox-dispatcher tick (H52, docs/product/rules.md §5.4), each
   * dispatched and committed in its own transaction (dispatcher.ts) so
   * raising this doesn't grow the duplicate-send blast radius of a mid-batch
   * crash. The drain runs every 5s regardless of batch size; 100 covers a
   * mass-send (an announcement fanned out to every attendee on 2-3 channels
   * at once) without needing to bump it per event. See
   * docs/operations/big-event-readiness.md.
   */
  NOTIFICATION_OUTBOX_BATCH_SIZE: z.coerce.number().int().min(1).max(500).default(100),
  /**
   * Campaign emails handed to the relay per minute, by all worker processes together (#1420).
   * Keep it under what the relay takes, so account and event email always has room.
   */
  CAMPAIGN_EMAIL_PER_MINUTE: z.coerce.number().int().min(1).max(6_000).default(300),

  /**
   * Operational rate limits for scanner mutations (#538, docs/api/rate-limiting.md),
   * per authenticated staff user, backed by Valkey (`lib/rate-limit.ts`) so
   * they're shared across API replicas. Unlike the auth rate limits (fixed
   * in code; a security-posture change belongs in a review, not a runtime
   * toggle), these are env-configurable because event-day throughput needs
   * may require live tuning without a redeploy.
   */
  RATE_LIMIT_SCAN_MAX: z.coerce.number().int().positive().default(120),
  RATE_LIMIT_SCAN_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),
  RATE_LIMIT_SNAPSHOT_MAX: z.coerce.number().int().positive().default(20),
  RATE_LIMIT_SNAPSHOT_WINDOW_SECONDS: z.coerce.number().int().positive().default(60),

  /**
   * Apple Wallet / PassKit (H28). Neither platform is boot-mandatory; a
   * deploy without these just serves a clear 503 on the wallet endpoints
   * instead of an invalid/empty-signature pass. `*_PEM` values are
   * base64-encoded PEM content (not file paths): single-line env values are
   * how every other secret in this app is configured (S3, mail, auth), and
   * base64 sidesteps the newline problem with raw PEM in an env var.
   */
  APPLE_PASS_TYPE_IDENTIFIER: z.string().optional(),
  APPLE_TEAM_IDENTIFIER: z.string().optional(),
  APPLE_PASS_ORGANIZATION: z.string().default("hackOS"),
  APPLE_PASS_CERTIFICATE_PEM: z.string().optional(),
  APPLE_PASS_KEY_PEM: z.string().optional(),
  APPLE_PASS_KEY_PASSPHRASE: z.string().optional(),
  APPLE_WWDR_CERTIFICATE_PEM: z.string().optional(),
  /** Which APNs gateway to push pass updates to (H28). */
  APPLE_APNS_ENVIRONMENT: z.enum(["production", "sandbox"]).default("production"),
  /**
   * Numeric App Store ID (Adam ID) of the mobile app (H28): makes Wallet link
   * passes to the app through associatedStoreIdentifiers and the MOBILE_APP_SCHEME
   * deep link. Unset until the app has an App Store Connect record.
   */
  APPLE_PASS_APP_STORE_ID: z.preprocess(
    // deploy compose files default unset vars to ""; treat that as unset
    // instead of letting z.coerce turn it into 0 and fail boot.
    (v) => (v === "" ? undefined : v),
    z.coerce.number().int().positive().optional(),
  ),

  /**
   * Live Activities over APNs token auth (#966; H38, H25, H26). Optional:
   * when the key is unset the worker still drives Android Live Updates and
   * the read endpoint, and skips iOS pushes with one warning. The team id is
   * APPLE_TEAM_IDENTIFIER and the gateway APPLE_APNS_ENVIRONMENT, shared with
   * Wallet. `APNS_AUTH_KEY_P8` is the base64 of the `.p8` file, like the
   * other PEM secrets above.
   */
  /**
   * GitHub App (project repo linking and event activity ranking). All unset
   * disables the feature. `GITHUB_APP_PRIVATE_KEY_PEM` is the PEM or its base64.
   */
  GITHUB_APP_ID: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional()),
  GITHUB_APP_SLUG: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional()),
  GITHUB_APP_CLIENT_ID: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional()),
  GITHUB_APP_CLIENT_SECRET: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional()),
  GITHUB_APP_PRIVATE_KEY_PEM: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().optional(),
  ),
  GITHUB_WEBHOOK_SECRET: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional()),
  APNS_KEY_ID: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional()),
  APNS_AUTH_KEY_P8: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional()),
  /** The APNs topic is `<bundle>.push-type.liveactivity`. */
  APNS_BUNDLE_ID: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().default("com.hackudc.os"),
  ),
  /**
   * Lead time of schedule-item Live Activities (H25, H26, H59);
   * `live_activity_settings.lead_minutes` overrides it.
   */
  LIVE_ACTIVITY_LEAD_MINUTES: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.coerce.number().int().min(0).max(240).default(15),
  ),
  /**
   * Deadline Live Activity lead before `hacking_ends_at` (H19, #966); only used
   * when `hacking_starts_at` is unset, otherwise it spans the whole hacking
   * period.
   */
  LIVE_ACTIVITY_DEADLINE_LEAD_MINUTES: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.coerce.number().int().min(15).max(1440).default(180),
  ),
  /** H22, #966 */
  LIVE_ACTIVITY_ACCREDITATION_LEAD_MINUTES: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.coerce.number().int().min(0).max(1440).default(60),
  ),
  /** H22, #966 */
  LIVE_ACTIVITY_ACCREDITATION_TAIL_MINUTES: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.coerce.number().int().min(0).max(1440).default(60),
  ),

  /** H28. Optional like Apple Wallet: unset means the wallet endpoints answer 503. */
  GOOGLE_WALLET_ISSUER_ID: z.string().optional(),
  // Existing Event Ticket classes may have a legacy/custom ID that is not
  // derivable from the numeric issuer ID. When set, ticket JWTs reference
  // this exact class and omit inline class creation.
  GOOGLE_WALLET_EVENT_TICKET_CLASS_ID: z.string().optional(),
  GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL: z.string().optional(),
  GOOGLE_WALLET_PRIVATE_KEY_PEM: z.string().optional(),
  // Optional Event Ticket class branding. These must be publicly reachable
  // HTTPS image URLs because Google fetches them while rendering the pass.
  GOOGLE_WALLET_LOGO_URL: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z
      .string()
      .url()
      .refine((value) => value.startsWith("https://"), "must use HTTPS")
      .optional(),
  ),
  GOOGLE_WALLET_HERO_IMAGE_URL: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z
      .string()
      .url()
      .refine((value) => value.startsWith("https://"), "must use HTTPS")
      .optional(),
  ),
  GOOGLE_WALLET_WIDE_LOGO_URL: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z
      .string()
      .url()
      .refine((value) => value.startsWith("https://"), "must use HTTPS")
      .optional(),
  ),
  GOOGLE_WALLET_BACKGROUND_COLOR: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().regex(hexColor).optional(),
  ),
  WALLET_FOREGROUND_COLOR: z.string().regex(hexColor).default("#fafafa"),
  WALLET_LABEL_COLOR: z.string().regex(hexColor).default("#030846"),
  WALLET_WEBSITE_URL: z.string().url().default("https://os.hackudc.com"),
  WALLET_SHOW_DIRECTIONS: z.enum(["true", "false"]).default("true"),
  WALLET_SHOW_SCHEDULE: z.enum(["true", "false"]).default("true"),
  WALLET_SCHEDULE_URL: z.preprocess((v) => (v === "" ? undefined : v), z.string().url().optional()),
  WALLET_ANDROID_PACKAGE_NAME: z.string().default("com.hackudc.os"),
  WALLET_ANDROID_STORE_URL: z
    .string()
    .url()
    .default("https://play.google.com/store/apps/details?id=com.hackudc.os"),
  WALLET_APPLE_OPTIONS_JSON: walletJson,
  WALLET_GOOGLE_CLASS_OPTIONS_JSON: walletJson,
  WALLET_GOOGLE_OBJECT_OPTIONS_JSON: walletJson,

  /**
   * Render worker that draws campaign pieces (#1420, docs/features/campaign-render.md). Both or
   * nothing: without them asking for a render answers 503.
   */
  RENDER_WORKER_URL: z.preprocess((v) => (v === "" ? undefined : v), z.url().optional()),
  RENDER_SECRET: z.preprocess((v) => (v === "" ? undefined : v), z.string().optional()),
  /** The logos, drawings, typefaces and colors of the pieces (#2138, docs/features/brand.md). */
  BRAND_DIR: z.preprocess(
    (v) => (v === "" ? undefined : v),
    z.string().default("assets/brand/hackudc-2027"),
  ),

  /**
   * Optional automatic translation for announcement content (H50). Entirely
   * optional: every translation surface (API and both frontends) must keep
   * working with manual-only entry when neither provider is configured; see
   * modules/translations/provider/ for the isolated provider boundary.
   */
  TRANSLATE_PROVIDER: z.enum(["google", "libretranslate"]).default("google"),
  GOOGLE_TRANSLATE_API_KEY: z.string().optional(),
  LIBRETRANSLATE_URL: z.string().optional(),
  LIBRETRANSLATE_API_KEY: z.string().optional(),

  /**
   * Social publishing (#1420, docs/features/campaigns/social-provider.md). Without the key and the profile
   * everything social answers 503 and nothing else changes. Each environment has its own profile,
   * named after the host of WEB_URL: a value copied from another environment is refused.
   */
  DISCORD_BOT_TOKEN: optionalText,
  /** Of the same application: people prove with it which Discord account is theirs. */
  DISCORD_CLIENT_SECRET: optionalText,
  /** Like `ZERNIO_API_URL`. */
  DISCORD_API_URL: z.string().url().default(DISCORD_API_URL),
  ZERNIO_API_KEY: optionalText,
  ZERNIO_PROFILE_ID: optionalText,
  ZERNIO_WEBHOOK_SECRET: optionalText,
  /** Only for a local fake: production refuses to boot with another address. */
  ZERNIO_API_URL: z.string().url().default(ZERNIO_API_URL),
});

type EnvValues = z.infer<typeof envSchema>;
type EnvIssue = { message: string; path?: string[] };

function allOrNone(values: unknown[]): boolean {
  return !values.some(Boolean) || values.every(Boolean);
}

// The default secret is public in this repository: booting production
// with it (or a weak one) would let anyone forge signed values (#537).
function authSecretIssues(v: EnvValues): EnvIssue[] {
  const problem =
    v.NODE_ENV === "production" ? unsafeProductionAuthSecret(v.BETTER_AUTH_SECRET) : null;
  if (!problem) return [];
  return [
    {
      path: ["BETTER_AUTH_SECRET"],
      message: `BETTER_AUTH_SECRET ${problem}; set a random value of at least ${MIN_PRODUCTION_AUTH_SECRET_LENGTH} characters, e.g. openssl rand -base64 32 (#537)`,
    },
  ];
}

// A half-set platform is almost always a deploy mistake (typo'd var
// name, one secret missing from the store); catch it at boot, in every
// env, without requiring the platform to be configured at all.
function walletIssues(v: EnvValues): EnvIssue[] {
  const issues: EnvIssue[] = [];
  const apple = [v.APPLE_PASS_CERTIFICATE_PEM, v.APPLE_PASS_KEY_PEM, v.APPLE_WWDR_CERTIFICATE_PEM];
  if (!allOrNone(apple)) {
    issues.push({
      message:
        "APPLE_PASS_CERTIFICATE_PEM, APPLE_PASS_KEY_PEM and APPLE_WWDR_CERTIFICATE_PEM must be set together (H28)",
    });
  }
  const google = [
    v.GOOGLE_WALLET_ISSUER_ID,
    v.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL,
    v.GOOGLE_WALLET_PRIVATE_KEY_PEM,
  ];
  if (!allOrNone(google)) {
    issues.push({
      message:
        "GOOGLE_WALLET_ISSUER_ID, GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL and GOOGLE_WALLET_PRIVATE_KEY_PEM must be set together (H28)",
    });
  }
  return issues;
}

function apnsIssues(v: EnvValues): EnvIssue[] {
  const issues: EnvIssue[] = [];
  if (Boolean(v.APNS_KEY_ID) !== Boolean(v.APNS_AUTH_KEY_P8)) {
    issues.push({ message: "APNS_KEY_ID and APNS_AUTH_KEY_P8 must be set together (#966)" });
  }
  if (v.APNS_KEY_ID && !v.APPLE_TEAM_IDENTIFIER) {
    issues.push({ message: "APNS_KEY_ID requires APPLE_TEAM_IDENTIFIER (#966)" });
  }
  return issues;
}

// The API key or the bot's token goes to these addresses (#1420).
function socialIssues(v: EnvValues): EnvIssue[] {
  if (v.NODE_ENV !== "production") return [];
  const official = { DISCORD_API_URL, ZERNIO_API_URL };
  return Object.entries(official)
    .filter(([name, url]) => v[name as keyof typeof official] !== url)
    .map(([name]) => ({ path: [name], message: `${name} cannot change in production (#1420)` }));
}

const parsed = envSchema
  .superRefine((v, ctx) => {
    for (const issue of [
      ...authSecretIssues(v),
      ...walletIssues(v),
      ...apnsIssues(v),
      ...socialIssues(v),
    ]) {
      ctx.addIssue({ code: "custom", ...issue });
    }
  })
  .parse(process.env);

const dbPoolMax =
  parsed.DB_POOL_MAX ??
  (parsed.NODE_ENV === "test" ? 5 : parsed.NODE_ENV === "production" ? 24 : 20);

// Either address alone is enough: the unset one falls back to the other
// (empty counts as unset, as Compose passes "" for missing vars).
const mailFromAddress =
  parsed.MAIL_FROM_ADDRESS?.trim() ||
  parsed.MAIL_AUTH_FROM_ADDRESS?.trim() ||
  "noreply@hackos.local";
const mailAuthFromAddress = parsed.MAIL_AUTH_FROM_ADDRESS?.trim() || mailFromAddress;

export const config = {
  ...parsed,
  // False when only the local placeholder sender is in effect (H52).
  mailSenderConfigured: Boolean(
    parsed.MAIL_FROM_ADDRESS?.trim() || parsed.MAIL_AUTH_FROM_ADDRESS?.trim(),
  ),
  MAIL_FROM_ADDRESS: mailFromAddress,
  MAIL_AUTH_FROM_ADDRESS: mailAuthFromAddress,
  SSE_NAMESPACE: parsed.SSE_NAMESPACE ?? parsed.NODE_ENV,
  isTest: parsed.NODE_ENV === "test",
  isProd: parsed.NODE_ENV === "production",
  workersInline: parsed.WORKERS_INLINE ?? parsed.NODE_ENV !== "production",
  logExpoPushTickets: parsed.LOG_EXPO_PUSH_TICKETS ?? false,
  logExpoPushTokens: parsed.LOG_EXPO_PUSH_TOKENS ?? false,
  logExpoPushUnsafeDebug: parsed.LOG_EXPO_PUSH_UNSAFE_DEBUG ?? false,
  smtpSecure: parsed.SMTP_SECURE ?? false,
  // Local Mailpit does not advertise STARTTLS; deployed relays must do so
  // unless they use implicit TLS (SMTPS) instead.
  smtpRequireTls:
    parsed.SMTP_REQUIRE_TLS ?? (parsed.NODE_ENV === "production" && !parsed.SMTP_SECURE),
  dbPoolMax,
  requestAdmissionMaxConcurrent: parsed.REQUEST_ADMISSION_MAX_CONCURRENT ?? dbPoolMax * 4,
  trustProxy: parsed.TRUST_PROXY ?? parsed.NODE_ENV === "production",
  appleWalletConfigured: Boolean(
    parsed.APPLE_PASS_CERTIFICATE_PEM &&
      parsed.APPLE_PASS_KEY_PEM &&
      parsed.APPLE_WWDR_CERTIFICATE_PEM,
  ),
  githubConfigured: Boolean(
    parsed.GITHUB_APP_ID &&
      parsed.GITHUB_APP_SLUG &&
      parsed.GITHUB_APP_CLIENT_ID &&
      parsed.GITHUB_APP_CLIENT_SECRET &&
      parsed.GITHUB_APP_PRIVATE_KEY_PEM &&
      parsed.GITHUB_WEBHOOK_SECRET,
  ),
  liveActivityApnsConfigured: Boolean(
    parsed.APNS_KEY_ID && parsed.APNS_AUTH_KEY_P8 && parsed.APPLE_TEAM_IDENTIFIER,
  ),
  googleWalletConfigured: Boolean(
    parsed.GOOGLE_WALLET_ISSUER_ID &&
      parsed.GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL &&
      parsed.GOOGLE_WALLET_PRIVATE_KEY_PEM,
  ),
};
