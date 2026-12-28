import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { outputs } from "./ci-changes.mjs";
import { unexplained } from "./ci-gate.mjs";

const HEAVY = ["api-test", "web-test", "browser-smoke", "mobile-test", "container-test", "build"];
const ALL = ["lint", "typecheck", "changes", ...HEAVY];

/** What `toJSON(needs)` holds: everything passed, except the jobs in `results`. */
function needs(results = {}, detected = outputs([])) {
  const all = Object.fromEntries(
    ALL.map((job) => [job, { result: results[job] ?? "success", outputs: {} }]),
  );
  if (all.changes.result === "success") all.changes.outputs = detected;
  return all;
}
const skipped = (...jobs) => Object.fromEntries(jobs.map((job) => [job, "skipped"]));

test("passes when every job passed", () => {
  assert.deepEqual(unexplained(needs()), []);
});

test("fails when any job failed or was cancelled", () => {
  for (const job of ALL)
    for (const result of ["failure", "cancelled"])
      for (const event of [{}, { push: true }, { draft: true }])
        assert.deepEqual(unexplained(needs({ [job]: result }), event), [job]);
});

test("accepts a skip only when the detection said the job was not needed", () => {
  const docs = outputs(["docs/testing/README.md"]);
  assert.deepEqual(unexplained(needs(skipped(...HEAVY), docs)), []);
  assert.deepEqual(unexplained(needs(skipped(...HEAVY))), HEAVY);
  assert.deepEqual(unexplained(needs(skipped("lint", "typecheck"), docs)), ["lint", "typecheck"]);

  const mobile = outputs(["apps/mobile/lib/tabs.ts"]);
  assert.deepEqual(unexplained(needs(skipped(...HEAVY), mobile)), ["mobile-test"]);
});

test("a detection that failed explains nothing", () => {
  const broken = needs({ changes: "failure", ...skipped("api-test") });
  assert.deepEqual(unexplained(broken), ["changes", "api-test"]);
});

test("after a merge only the detection and the images may be skipped", () => {
  const push = { push: true };
  assert.deepEqual(unexplained(needs(skipped("changes", "build")), push), []);
  assert.deepEqual(unexplained(needs(skipped("changes", "build", "web-test")), push), ["web-test"]);
});

test("a draft needs only lint and typecheck", () => {
  const draft = { draft: true };
  assert.deepEqual(unexplained(needs(skipped("changes", ...HEAVY)), draft), []);
  assert.deepEqual(unexplained(needs(skipped("lint", "changes", ...HEAVY)), draft), ["lint"]);
});

test("the command exits with the verdict", () => {
  const run = (results) =>
    spawnSync("node", [join(import.meta.dirname, "ci-gate.mjs")], {
      encoding: "utf8",
      env: { PATH: process.env.PATH, NEEDS: JSON.stringify(needs(results)) },
    });
  assert.equal(run().status, 0);
  const failed = run({ "browser-smoke": "failure" });
  assert.equal(failed.status, 1);
  assert.match(failed.stdout, /::error title=CI did not pass::browser-smoke/);
});

test("the last job waits for every other job of the workflow", () => {
  const workflow = readFileSync(join(import.meta.dirname, "../.github/workflows/ci.yml"), "utf8");
  const jobs = [...workflow.split(/^jobs:$/m)[1].matchAll(/^ {2}([\w-]+):$/gm)].map((m) => m[1]);
  const gate = workflow.split(/^ {2}ci:$/m)[1];
  const waitsFor = [...gate.match(/needs:\s*\[([^\]]*)\]/)[1].matchAll(/[\w-]+/g)].map((m) => m[0]);
  // The summaries only repeat the result of their shards under the names the rulesets require.
  const expected = jobs.filter((job) => job !== "ci" && !job.endsWith("-summary"));
  assert.deepEqual(waitsFor.sort(), expected.sort());
  assert.deepEqual(expected.sort(), [...ALL].sort());
});
