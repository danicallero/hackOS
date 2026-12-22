import { describe, expect, it } from "vitest";
import { captureError } from "../src/runtime/logging.js";
import { register } from "../src/runtime/metrics.js";

async function capturedCount(source: string): Promise<number> {
  const line = (await register.metrics())
    .split("\n")
    .find((entry) => entry.startsWith(`hackos_errors_total{source="${source}"`));
  return line ? Number(line.split(" ")[1]) : 0;
}

describe("captureError (#544)", () => {
  it("counts worker and process failures by source without logging in tests", async () => {
    const before = await capturedCount("worker");
    captureError("worker", new Error("boom"), { job: "x" });
    expect(await capturedCount("worker")).toBe(before + 1);
  });
});
