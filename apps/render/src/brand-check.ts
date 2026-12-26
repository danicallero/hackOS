import { checkLibrary } from "./brand/check.js";
import { HACKUDC_2027 } from "./brand/hackudc-2027.js";
import { findWorkspaceRoot } from "./brand/library.js";

const brandDir = process.env.HACKOS_BRAND_DIR || null;
const problems = await checkLibrary(HACKUDC_2027, {
  repo: findWorkspaceRoot(process.cwd()),
  brandDir,
});
for (const problem of problems) console.error(problem);
if (!brandDir) console.error("HACKOS_BRAND_DIR is not set: files kept out of git were not checked");
if (problems.length > 0 || !brandDir) process.exitCode = 1;
else console.log(`${HACKUDC_2027.id}: every file is present at the size the library declares`);
