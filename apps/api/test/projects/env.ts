/**
 * H19/H20: must be the first import, before config.ts reads VALKEY_URL; other shards FLUSHDB the
 * default DB.
 */
process.env.VALKEY_URL = process.env.TEST_VALKEY_URL ?? "redis://localhost:6379/3";
