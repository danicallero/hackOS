/** Own Valkey logical DB (see test/queue/env.ts). Import first. */
process.env.VALKEY_URL = process.env.TEST_VALKEY_URL ?? "redis://localhost:6379/7";
