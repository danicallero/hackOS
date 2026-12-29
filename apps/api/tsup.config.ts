import { defineConfig } from "tsup";

export default defineConfig({
  entry: {
    server: "src/server.ts",
    worker: "src/worker.ts",
    // Not imported: `src/modules/brand/font.ts` runs it as a process (#2138).
    "font-process": "src/modules/brand/font-process.ts",
    migrate: "scripts/migrate-cli.ts",
    seed: "scripts/seed.ts",
    "event-day-load": "scripts/event-day-load.ts",
    "create-superadmin": "scripts/create-superadmin.ts",
  },
  format: ["esm"],
  target: "node22",
  platform: "node",
  sourcemap: true,
  clean: true,
  // workspace packages ship TS source; bundle them into the output
  noExternal: [/^@hackos\//],
});
