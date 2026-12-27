import { parseArgs } from "node:util";

export const BATCH_USAGE = `Usage: pnpm --filter @hackos/render batch \\
  --request pieces.json --out renders/launch [--concurrency 1] [--timeout 300]`;

export interface BatchCommand {
  requestPath: string;
  outDir: string;
  concurrency: number;
  timeoutMs: number;
}

export function parseBatchArgs(argv: string[]): BatchCommand {
  const { values } = parseArgs({
    args: argv,
    options: {
      request: { type: "string" },
      out: { type: "string" },
      concurrency: { type: "string", default: "1" },
      timeout: { type: "string", default: "300" },
    },
    strict: true,
  });
  if (!values.request) throw new Error("--request is required");
  if (!values.out) throw new Error("--out is required");
  return {
    requestPath: values.request,
    outDir: values.out,
    concurrency: positiveInteger("--concurrency", values.concurrency),
    timeoutMs: positiveInteger("--timeout", values.timeout) * 1000,
  };
}

function positiveInteger(option: string, value: string): number {
  if (!/^[1-9]\d{0,5}$/.test(value)) throw new Error(`${option} must be a whole number above 0`);
  return Number(value);
}
