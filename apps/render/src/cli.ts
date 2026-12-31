import { resolve } from "node:path";
import { brandFolderFrom, readBrandFolder } from "./brand/folder.js";
import { HACKUDC_2027 } from "./brand/hackudc-2027.js";
import { findWorkspaceRoot } from "./brand/library.js";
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

// pnpm runs the script inside apps/render; INIT_CWD is where the person typed it.
const fromTyped = (path: string) => resolve(process.env.INIT_CWD ?? process.cwd(), path);

const repo = findWorkspaceRoot(process.cwd());
try {
  const result = await renderCampaign(command.request, {
    engine: hyperframesEngine,
    brand: HACKUDC_2027,
    brandRoots: {
      repo,
      files: await readBrandFolder(brandFolderFrom(repo, command.brandFolder)),
    },
    images: Object.fromEntries(
      Object.entries(command.images).map(([name, path]) => [name, fromTyped(path)]),
    ),
    outPath: fromTyped(command.outPath),
    timeoutMs: command.timeoutMs,
  });
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(messageOf(error));
  process.exitCode = 1;
}
