/**
 * MUST be the first import of every exports test (see test/queue/env.ts). This suite claims Valkey
 * DB 15.
 */
process.env.VALKEY_URL = process.env.TEST_VALKEY_URL ?? "redis://localhost:6379/15";
