import { parseArgs } from "node:util";
import { checkBrandFiles, checkLibrary } from "./brand/check.js";
import { brandFolderFrom, readBrandFolder } from "./brand/folder.js";
import { HACKUDC_2027 } from "./brand/hackudc-2027.js";
import { findWorkspaceRoot } from "./brand/library.js";

try {
  const { values } = parseArgs({ options: { brand: { type: "string" } } });
  const repo = findWorkspaceRoot(process.cwd());
  const problems = [
    ...(await checkLibrary(HACKUDC_2027, repo)),
    ...(await checkBrandFiles(await readBrandFolder(brandFolderFrom(repo, values.brand)))),
  ];
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) process.exitCode = 1;
  else console.log("Every slot has a file that fits it");
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
