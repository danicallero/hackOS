/**
 * MUST be the first import of every challenges test: a flush-isolated Valkey DB so a sibling
 * suite's flushdb cannot wipe the capability cache mid-test.
 */
process.env.VALKEY_URL = process.env.TEST_VALKEY_URL ?? "redis://localhost:6379/9";
