import type { FastifyServerOptions, RouteOptions } from "fastify";
import { afterAll, expect, it, vi } from "vitest";

const routes = vi.hoisted(() => [] as RouteOptions[]);
vi.mock("fastify", async (importOriginal) => {
  const original = await importOriginal<typeof import("fastify")>();
  return {
    ...original,
    default: (options: FastifyServerOptions) => {
      const app = original.default(options);
      app.addHook("onRoute", (route) => {
        if (route.config?.routeAccessPolicy?.kind === "capability") routes.push(route);
      });
      return app;
    },
  };
});

it("enforces every capability policy with a matching route guard", async () => {
  const { buildTestApp } = await import("./helpers.js");
  const { capabilityGuardPolicy } = await import("../src/lib/capabilities.js");
  const app = await buildTestApp();
  await app.ready();
  try {
    const ledger = app.routePolicyLedger.filter((row) => row.policy.kind === "capability");
    const failures: string[] = [];
    for (const row of ledger) {
      if (row.policy.kind !== "capability") continue;
      const route = routes.find(
        (candidate) =>
          candidate.url === row.url &&
          (Array.isArray(candidate.method) ? candidate.method : [candidate.method]).includes(
            row.method,
          ),
      );
      const guards = [route?.preHandler]
        .flat()
        .filter(Boolean)
        .flatMap((handler) => {
          const capabilities = (handler as unknown as Record<symbol, string[]>)[
            capabilityGuardPolicy
          ];
          return capabilities ? [{ handler, capabilities }] : [];
        });
      const expected: readonly string[] = row.policy.capability
        ? [row.policy.capability]
        : (row.policy.anyOf ?? row.policy.allOf ?? []);
      const matches = row.policy.allOf
        ? expected.every((capability) =>
            guards.some(
              (guard) => guard.capabilities.length === 1 && guard.capabilities[0] === capability,
            ),
          )
        : guards.some(
            (guard) =>
              guard.capabilities.length > 0 &&
              guard.capabilities.every((capability) => expected.includes(capability)),
          );
      if (!matches) {
        failures.push(
          `${row.method} ${row.url}: ${JSON.stringify(row.policy)} (guards: ${JSON.stringify(guards.map((guard) => guard.capabilities))})`,
        );
        continue;
      }
      for (const guard of guards) {
        const invoke = guard.handler as unknown as (
          request: object,
          reply: object,
        ) => Promise<void>;
        await expect(
          invoke({ userId: null }, {}),
          `${row.method} ${row.url} anonymous`,
        ).rejects.toMatchObject({ statusCode: 401 });
        await expect(
          invoke(
            {
              userId: 1,
              authorizationContext: { effectiveCapabilities: Promise.resolve(new Set()) },
            },
            {},
          ),
          `${row.method} ${row.url} without capabilities`,
        ).rejects.toMatchObject({ statusCode: 403 });
      }
    }
    expect(ledger.length).toBeGreaterThan(0);
    expect(failures).toEqual([]);
  } finally {
    await app.close();
  }
});

afterAll(async () => {
  const { closeValkey } = await import("../src/lib/valkey.js");
  await closeValkey();
});
