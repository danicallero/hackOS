// Always exits 0 so it can run after a failed test step without masking that step's
// result.
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const files = process.argv.slice(2);
const buckets = { unexpected: [], flaky: [] };
const specSeconds = new Map();
let total = 0;
let reports = 0;
let longestRunMinutes = 0;

function walk(suite, titles) {
  const path = suite.title ? [...titles, suite.title] : titles;
  for (const spec of suite.specs ?? []) {
    for (const test of spec.tests ?? []) {
      total += 1;
      const seconds = (test.results ?? []).reduce((sum, r) => sum + r.duration, 0) / 1000;
      specSeconds.set(spec.file, (specSeconds.get(spec.file) ?? 0) + seconds);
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
    longestRunMinutes = Math.max(longestRunMinutes, (report.stats?.duration ?? 0) / 60_000);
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
  const testSeconds = [...specSeconds.values()].reduce((sum, seconds) => sum + seconds, 0);
  lines.push(
    "",
    `Longest run: ${longestRunMinutes.toFixed(1)} min. Slowest specs:`,
    "",
    "| Spec | Seconds | Share |",
    "| --- | ---: | ---: |",
  );
  for (const [file, seconds] of [...specSeconds].sort((a, b) => b[1] - a[1]).slice(0, 10))
    lines.push(
      `| ${file} | ${seconds.toFixed(0)} | ${((100 * seconds) / testSeconds).toFixed(0)}% |`,
    );
}
for (const row of buckets.flaky)
  console.log(`::warning title=Flaky browser test::${row.project}: ${row.name}`);

// The suite once grew fourfold in nine days without anyone noticing.
const budget = Number(process.env.BROWSER_BUDGET_MINUTES);
if (budget && longestRunMinutes > budget)
  console.log(
    `::warning title=Slow browser shard::${heading} took ${longestRunMinutes.toFixed(1)} min, over its ${budget} min budget. Its slowest specs are in the job summary.`,
  );

const output = lines.join("\n");
console.log(output);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${output}\n`);
