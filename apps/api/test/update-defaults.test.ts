import { expect, it } from "vitest";
import { useTestApp } from "./helpers.js";

const getApp = useTestApp();

/** A participant link needs its form, so leaving it out answers 400; other links have none (H10). */
const HARMLESS = ["PUT /api/invites/user-links/{id} applicationId"];

type BodySchema = {
  properties?: Record<string, { default?: unknown }>;
  allOf?: BodySchema[];
  anyOf?: BodySchema[];
  oneOf?: BodySchema[];
};

function defaulted(schema: BodySchema | undefined): string[] {
  if (!schema) return [];
  return [
    ...Object.entries(schema.properties ?? {}).flatMap(([field, property]) =>
      "default" in property ? [field] : [],
    ),
    ...[schema.allOf, schema.anyOf, schema.oneOf].flatMap((parts) =>
      (parts ?? []).flatMap(defaulted),
    ),
  ];
}

it("no update route fills in a default over the stored value (#2037)", async () => {
  const app = await getApp();
  const spec = (await app.inject({ method: "GET", url: "/documentation/json" })).json() as {
    paths: Record<
      string,
      Record<string, { requestBody?: { content?: Record<string, { schema?: BodySchema }> } }>
    >;
  };
  const updates = Object.entries(spec.paths).flatMap(([path, methods]) =>
    (["put", "patch"] as const).flatMap((method) => {
      const schema = methods[method]?.requestBody?.content?.["application/json"]?.schema;
      return schema ? [{ route: `${method.toUpperCase()} ${path}`, schema }] : [];
    }),
  );
  expect(updates.length).toBeGreaterThan(50);
  expect(
    updates.flatMap(({ route, schema }) => defaulted(schema).map((field) => `${route} ${field}`)),
  ).toEqual(HARMLESS);
});
