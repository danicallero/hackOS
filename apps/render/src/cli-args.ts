import { parseArgs } from "node:util";

const DEFAULT_TIMEOUT_SECONDS = 300;

export const USAGE = `Usage: pnpm --filter @hackos/render render \\
  --template sample --format story --locale es --output mp4 \\
  --field title="HackUDC 2027" [--field subtitle="..."] [--image name=photo.jpg] \\
  [--confirm-public winners] [--brand ~/hackos-brand/hackudc-2027] \\
  --out renders/story.mp4 [--timeout 300]`;

export interface CliCommand {
  request: {
    template: string | undefined;
    format: string | undefined;
    locale: string | undefined;
    output: string | undefined;
    fields: Record<string, string>;
    confirmedPublic?: string[];
  };
  /** Paths as typed, by image name. */
  images: Record<string, string>;
  /** The folder with the brand's files, as typed; the template may use none. */
  brandFolder: string | undefined;
  outPath: string;
  timeoutMs: number;
}

/** The request is validated later against the shared contract, with its own messages. */
export function parseCliArgs(argv: string[]): CliCommand {
  const { values } = parseArgs({
    args: argv,
    options: {
      template: { type: "string" },
      format: { type: "string" },
      locale: { type: "string" },
      output: { type: "string" },
      field: { type: "string", multiple: true },
      image: { type: "string", multiple: true },
      "confirm-public": { type: "string", multiple: true },
      brand: { type: "string" },
      out: { type: "string" },
      timeout: { type: "string" },
    },
    strict: true,
  });
  if (!values.out) throw new Error("--out is required");
  const timeoutSeconds = Number(values.timeout ?? DEFAULT_TIMEOUT_SECONDS);
  if (!Number.isInteger(timeoutSeconds) || timeoutSeconds <= 0) {
    throw new Error("--timeout must be a whole number of seconds");
  }
  return {
    request: {
      template: values.template,
      format: values.format,
      locale: values.locale,
      output: values.output,
      fields: Object.fromEntries((values.field ?? []).map((entry) => splitPair("field", entry))),
      ...(values["confirm-public"] && { confirmedPublic: values["confirm-public"] }),
    },
    images: Object.fromEntries((values.image ?? []).map((entry) => splitPair("image", entry))),
    brandFolder: values.brand,
    outPath: values.out,
    timeoutMs: timeoutSeconds * 1000,
  };
}

function splitPair(option: string, entry: string): [string, string] {
  const separator = entry.indexOf("=");
  if (separator <= 0) throw new Error(`--${option} takes name=value, got "${entry}"`);
  return [entry.slice(0, separator), entry.slice(separator + 1)];
}
