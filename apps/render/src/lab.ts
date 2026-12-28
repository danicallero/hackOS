import { constants } from "node:os";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { readBrandFolder } from "./brand/folder.js";
import { HACKUDC_2027 } from "./brand/hackudc-2027.js";
import { findWorkspaceRoot } from "./brand/library.js";
import { hyperframesEngine } from "./hyperframes.js";
import { startLab } from "./lab/server.js";

const USAGE =
  "Usage: pnpm --filter @hackos/render lab [--port 4180] [--brand ~/hackos-brand/hackudc-2027]";

function readOptions(): { port: number; brandFolder: string | null } {
  const { values } = parseArgs({
    options: { port: { type: "string", default: "4180" }, brand: { type: "string" } },
  });
  const port = Number(values.port);
  if (!/^\d+$/.test(values.port) || port < 1 || port > 65_535) {
    throw new Error("--port must be a number from 1 to 65535");
  }
  // pnpm runs the script inside apps/render; INIT_CWD is where the person typed it.
  const from = process.env.INIT_CWD ?? process.cwd();
  return { port, brandFolder: values.brand ? resolve(from, values.brand) : null };
}

function explain(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") return error.message;
  return "That port is taken, maybe by another lab: choose another one with --port";
}

try {
  const { port, brandFolder } = readOptions();
  const lab = await startLab({
    engine: hyperframesEngine,
    brand: HACKUDC_2027,
    brandRoots: {
      repo: findWorkspaceRoot(process.cwd()),
      files: brandFolder ? await readBrandFolder(brandFolder) : {},
    },
    port,
  });
  console.log(`Template lab: ${lab.url} (Ctrl+C to stop)`);
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
    process.on(signal, () => {
      process.exitCode = signal === "SIGINT" ? 0 : 128 + constants.signals[signal];
      void lab.close();
    });
  }
} catch (error) {
  console.error(`${explain(error)}\n${USAGE}`);
  process.exitCode = 1;
}
