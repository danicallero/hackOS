import { describe, expect, it } from "vitest";
import { useTestApp } from "./helpers.js";

const getApp = useTestApp();

const observation = {
  surface: "participant-queue",
  topic: "user",
  trigger: "sse",
  refetches: 12,
  windowSeconds: 30,
};

async function report(payload: Record<string, unknown>) {
  return (await getApp()).inject({ method: "POST", url: "/api/telemetry/refetch-storm", payload });
}

describe("browser refetch-storm telemetry (H38, #544)", () => {
  it.each(["sse", "poll"])("records the aggregate count and window for %s", async (trigger) => {
    const response = await report({ ...observation, trigger });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ accepted: true });

    const metrics = await (await getApp()).inject({ method: "GET", url: "/metrics" });
    expect(metrics.statusCode).toBe(200);
    const samples = metrics.body
      .split("\n")
      .filter(
        (line) =>
          line.includes('surface="participant-queue"') &&
          line.includes('topic="user"') &&
          line.includes(`trigger="${trigger}"`),
      )
      .map((line) => line.replace(/\{[^{}]*\}/, ""));
    expect(samples).toEqual(
      expect.arrayContaining([
        "hackos_browser_refetch_storms_total 1",
        "hackos_browser_refetches_total 12",
        "hackos_browser_refetch_storm_window_seconds_sum 30",
      ]),
    );
  });

  it.each([
    { topic: "user:123" },
    { refetches: 0 },
    { refetches: 1001 },
    { windowSeconds: 301 },
  ])("rejects out-of-contract observations with %j", async (invalid) => {
    const response = await report({ ...observation, ...invalid });
    expect(response.statusCode).toBe(400);
  });
});
