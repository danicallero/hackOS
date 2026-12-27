import { defineConfig } from "tsup";

export default defineConfig({
  entry: { worker: "src/worker.ts" },
  format: ["esm"],
  target: "node22",
  platform: "node",
  clean: true,
  // Workspace packages ship TS source, and zod is a dependency of theirs, not of this one.
  noExternal: [/^@hackos\//, "zod"],
});
