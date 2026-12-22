/** Must be the first import: claims its own flush-isolated Valkey logical DB. */
process.env.VALKEY_URL = process.env.TEST_VALKEY_URL ?? "redis://localhost:6379/8";
