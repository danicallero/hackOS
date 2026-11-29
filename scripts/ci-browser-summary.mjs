// Summarize Playwright JSON reports (artifacts/browser-results.json) for the
// GitHub job summary: failed and flaky tests, per project. Always exits 0 so
// it can run after a failed test step without masking that step's result.
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const files = process.argv.slice(2);
const buckets = { unexpected: [], flaky: [] };
let total = 0;
let reports = 0;

function walk(suite, titles) {
  const path = suite.title ? [...titles, suite.title] : titles;
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests ?? []) {
      total += 1;
      const bucket = buckets[test.status];
      if (!bucket) continue;
      const retries = (test.results ?? []).filter((r) => r.status !== "passed").length;
      bucket.push({
        project: test.projectName ?? "",
        name: [...path, spec.title].join(" › "),
        retries,
      });
    }
  }
  for (const child of suite.suites ?? []) walk(child, path);
}

for (const file of files) {
  if (!existsSync(file)) continue;
  try {
    const report = JSON.parse(readFileSync(file, "utf8"));
    reports += 1;
    for (const suite of report.suites ?? []) walk(suite, []);
  } catch (error) {
    console.log(`::warning::Could not read ${file}: ${error.message}`);
  }
}

const heading = process.env.SUMMARY_TITLE ?? "Browser results";
const lines = [`### ${heading}`, ""];
if (reports === 0) {
  lines.push("No Playwright report was produced (the run stopped before reporting).");
} else {
  lines.push(
    `${total} tests: **${buckets.unexpected.length} failed**, **${buckets.flaky.length} flaky** (passed only after a retry).`,
  );
  for (const [key, label] of [
    ["unexpected", "Failed"],
    ["flaky", "Flaky"],
  ]) {
    const rows = buckets[key];
    if (rows.length === 0) continue;
    lines.push(
      "",
      `#### ${label}`,
      "",
      "| Project | Test | Failed attempts |",
      "| --- | --- | ---: |",
    );
    for (const row of rows)
      lines.push(`| ${row.project} | ${row.name.replaceAll("|", "\\|")} | ${row.retries} |`);
  }
}
for (const row of buckets.flaky)
  console.log(`::warning title=Flaky browser test::${row.project}: ${row.name}`);

const output = lines.join("\n");
console.log(output);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${output}\n`);
