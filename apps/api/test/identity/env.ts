/**
 * Concurrent vitest processes may share one Valkey, and FLUSHDB clears only one logical DB.
 * Import this before any app code reads VALKEY_URL.
 */
process.env.VALKEY_URL = process.env.TEST_VALKEY_URL ?? "redis://localhost:6379/11";
