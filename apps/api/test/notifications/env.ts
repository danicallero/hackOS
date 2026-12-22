/**
 * Suites run in parallel against one Valkey and the capability cache is keyed `caps:<userId>` while
 * each suite's ids start at 1, so a sibling can poison or flush it mid-test: this suite takes logical
 * DB 10 (identity uses 11). Import first: config.ts reads VALKEY_URL on import.
 */
process.env.VALKEY_URL = process.env.TEST_VALKEY_URL ?? "redis://localhost:6379/10";
delete process.env.LOG_EXPO_PUSH_TICKETS;
delete process.env.LOG_EXPO_PUSH_TOKENS;
delete process.env.LOG_EXPO_PUSH_UNSAFE_DEBUG;
