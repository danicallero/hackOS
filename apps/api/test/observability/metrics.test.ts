import { describe, expect, it, vi } from "vitest";
import { useTestApp } from "../helpers.js";

const getApp = useTestApp();

async function scrape(): Promise<string> {
  const response = await getApp().then((app) => app.inject({ url: "/metrics" }));
  expect(response.statusCode).toBe(200);
  return response.body;
}

// #539: BullMQ depth and failures, and unexpected errors, are scrapeable.
describe("operational metrics", () => {
  it("exports job counts for every registered queue", async () => {
    const { registeredQueueNames } = await import("../../src/lib/queues.js");
    const body = await scrape();

    const names = registeredQueueNames();
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      expect(body).toContain(`hackos_bullmq_jobs{queue="${name}",state="waiting"}`);
    }
    expect(body).toContain('hackos_operational_collection_success{dependency="bullmq"} 1');
  });

  it("reports whether object storage answered (H44)", async () => {
    expect(await scrape()).toMatch(
      /hackos_operational_collection_success\{dependency="storage"\} [01]/,
    );
  });

  it("reports a failed collection instead of hanging when Valkey is not ready", async () => {
    await getApp();
    const { valkey } = await import("../../src/lib/valkey.js");
    const status = vi.spyOn(valkey, "status", "get").mockReturnValue("reconnecting");
    try {
      const body = await scrape();
      expect(body).toContain('hackos_operational_collection_success{dependency="bullmq"} 0');
    } finally {
      status.mockRestore();
    }
  });

  it("counts an unexpected 500", async () => {
    const { buildApp } = await import("../../src/app.js");
    const app = await buildApp();
    app.get(
      "/api/public/test-boom",
      { config: { routeAccessPolicy: { kind: "public", anonymousCategory: "health" } } },
      async () => {
        throw new Error("boom");
      },
    );
    try {
      const response = await app.inject({ url: "/api/public/test-boom" });
      expect(response.statusCode).toBe(500);
      const metrics = await app.inject({ url: "/metrics" });
      expect(metrics.body).toMatch(/hackos_errors_total\{source="http"\} [1-9]/);
    } finally {
      await app.close();
    }
  });
});
