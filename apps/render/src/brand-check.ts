import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkBrandFiles, checkLibrary } from "./brand/check.js";
import { readBrandFolder } from "./brand/folder.js";
import { HACKUDC_2027 } from "./brand/hackudc-2027.js";
import { findWorkspaceRoot } from "./brand/library.js";

try {
  const { values } = parseArgs({ options: { brand: { type: "string" } } });
  if (!values.brand) throw new Error("--brand takes the folder with the brand's files");
  const folder = resolve(process.env.INIT_CWD ?? process.cwd(), values.brand);
  const problems = [
    ...(await checkLibrary(HACKUDC_2027, findWorkspaceRoot(process.cwd()))),
    ...(await checkBrandFiles(await readBrandFolder(folder))),
  ];
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exitCode = 1;
  else console.log("Every slot has a file that fits it");
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
