#!/usr/bin/env node
// The last job of .github/workflows/ci.yml: it passes when every other job passed or was skipped
// for a reason known here. GitHub counts a skipped check as passed, so nothing else would notice
// a job that did not start. Usage: NEEDS='${{ toJSON(needs) }}' node scripts/ci-gate.mjs
import { pathToFileURL } from "node:url";

/** The output of `changes`, and its value, that lets each job be skipped (ci-changes.mjs). */
const SKIPPED_WHEN = {
  "api-test": ["api", "false"],
  "web-test": ["web", "false"],
  "browser-smoke": ["browser", "false"],
  "mobile-test": ["mobile", "false"],
  "container-test": ["collector", "false"],
  build: ["images", "[]"],
};

/** The jobs that neither passed nor had a reason to be skipped. */
export function unexplained(needs, { push = false, draft = false } = {}) {
  return Object.keys(needs).filter((job) => {
    if (needs[job].result !== "skipped") return needs[job].result !== "success";
    if (draft) return job === "lint" || job === "typecheck";
    // After a merge there is nothing to detect, and build.yml builds the images.
    if (push) return job !== "changes" && job !== "build";
    const [output, value] = SKIPPED_WHEN[job] ?? [];
    return !output || needs.changes?.outputs?.[output] !== value;
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const needs = JSON.parse(process.env.NEEDS);
  const failed = unexplained(needs, {
    push: process.env.GITHUB_EVENT_NAME === "push",
    draft: process.env.DRAFT === "true",
  });
  for (const [job, { result }] of Object.entries(needs))
    console.log(`${failed.includes(job) ? "✗" : "✓"} ${job}: ${result}`);
  if (failed.length) {
    console.log(`::error title=CI did not pass::${failed.join(", ")}`);
    process.exit(1);
  }
}
