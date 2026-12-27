import { resolve } from "node:path";
import { type CliCommand, parseCliArgs, USAGE } from "./cli-args.js";
import { hyperframesEngine } from "./hyperframes.js";
import { renderCampaign } from "./render.js";

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

let command: CliCommand;
try {
  command = parseCliArgs(process.argv.slice(2));
} catch (error) {
  console.error(`${messageOf(error)}\n${USAGE}`);
  process.exit(1);
}

try {
  const result = await renderCampaign(command.request, {
    engine: hyperframesEngine,
    // pnpm runs the script inside apps/render; INIT_CWD is where the person typed it.
    outPath: resolve(process.env.INIT_CWD ?? process.cwd(), command.outPath),
    timeoutMs: command.timeoutMs,
  });
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(messageOf(error));
  process.exitCode = 1;
}
