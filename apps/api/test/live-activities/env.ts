/**
 * Must be the first import: claims its own Valkey logical DB so a sibling suite's flushdb
 * cannot wipe it.
 */
process.env.VALKEY_URL = process.env.TEST_VALKEY_URL ?? "redis://localhost:6379/5";
