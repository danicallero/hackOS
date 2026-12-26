// Stands in for the HyperFrames process (#1420): it starts a child in a process group of
// its own, as Puppeteer does with Chrome, and writes both PIDs to the given file.
import { spawn } from "node:child_process";
import { renameSync, writeFileSync } from "node:fs";

const [pidFile, onStop] = process.argv.slice(2);

if (onStop === "ignore-sigterm") process.on("SIGTERM", () => {});
if (onStop === "finish-on-sigterm") {
  process.on("SIGTERM", () => {
    writeFileSync(`${pidFile}.asked`, "");
    process.exit(0);
  });
}
setInterval(() => {}, 1000);

const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
  detached: true,
  stdio: "ignore",
  windowsHide: true,
});
writeFileSync(`${pidFile}.tmp`, JSON.stringify([process.pid, child.pid]));
renameSync(`${pidFile}.tmp`, pidFile);
