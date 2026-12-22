/**
 * #1083: must be the first import, before config.ts reads VALKEY_URL, to get a flush-isolated
 * Valkey DB.
 */
process.env.VALKEY_URL = process.env.TEST_VALKEY_URL ?? "redis://localhost:6379/4";
