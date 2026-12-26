import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../src/app.js";
import { useTestApp } from "./helpers.js";

const { httpResponsesTotal, httpRequestDurationSeconds, httpRequestsInFlight } = await import(
  "../src/runtime/metrics.js"
);

const getApp = useTestApp();
let app: App;
const internalRoute = "/api/public/metrics-test/internal-error";
const walletRoute =
  "/api/wallet/apple/v1/devices/:deviceLibraryIdentifier/registrations/:passTypeIdentifier";

beforeAll(async () => {
  app = await getApp();
  const options = {
    config: { routeAccessPolicy: { kind: "public", anonymousCategory: "public-content" } },
  } as const;
  app.get(internalRoute, options, async () => {
    throw new Error("HTTP metrics regression");
  });
});

beforeEach(() => {
  httpResponsesTotal.reset();
  httpRequestDurationSeconds.reset();
});

async function inFlight() {
  return (await httpRequestsInFlight.get()).values[0]!.value;
}

async function expectResponseMetrics(route: string, statusClass: string) {
  const counter = (await httpResponsesTotal.get()).values.filter(
    (value) => "route" in value.labels && value.labels.route === route,
  );
  expect(counter).toHaveLength(1);
  expect(counter[0]).toMatchObject({ value: 1, labels: { status_class: statusClass } });
  const histogram = (await httpRequestDurationSeconds.get()).values.filter(
    (value) => "route" in value.labels && value.labels.route === route,
  );
  expect(
    histogram.every(
      (value) => "status_class" in value.labels && value.labels.status_class === statusClass,
    ),
  ).toBe(true);
  expect(histogram.find((value) => value.metricName?.endsWith("_count"))?.value).toBe(1);
  expect(histogram.find((value) => value.metricName?.endsWith("_sum"))?.value).toBeGreaterThan(0);
}

describe("HTTP response metrics (#891)", () => {
  it("counts a Wallet authentication error once using its final 401 status", async () => {
    const baseline = await inFlight();
    const response = await app.inject({
      method: "GET",
      url: "/api/wallet/apple/v1/devices/metrics-device/registrations/metrics-pass-type",
    });
    expect(response.statusCode).toBe(401);
    await expectResponseMetrics(walletRoute, "4xx");
    expect(await inFlight()).toBe(baseline);
  });

  it("counts an unexpected exception once using its final 500 status", async () => {
    const baseline = await inFlight();
    const response = await app.inject({ method: "GET", url: internalRoute });
    expect(response.statusCode).toBe(500);
    await expectResponseMetrics(internalRoute, "5xx");
    expect(await inFlight()).toBe(baseline);
  });
});
