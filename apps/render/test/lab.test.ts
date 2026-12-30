import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { request as httpRequest } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CAMPAIGN_FORMAT_IDS } from "@hackos/shared/campaign-render";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { HACKUDC_2027 } from "../src/brand/hackudc-2027.js";
import { findWorkspaceRoot } from "../src/brand/library.js";
import type { RenderEngine } from "../src/engine.js";
import { describeTemplate, type LabCatalog } from "../src/lab/describe.js";
import { type Lab, type LabProblem, startLab } from "../src/lab/server.js";
import { renderCampaign } from "../src/render.js";
import { TEMPLATES } from "../src/templates/index.js";
import { sampleTemplate } from "../src/templates/sample.js";
import type { CampaignTemplate } from "../src/templates/template.js";
import { writeStandInArt } from "./stand-in-art.js";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

let dir: string;
let lab: Lab;
let options: Parameters<typeof startLab>[0];

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "hackos-lab-test-"));
  const files = await writeStandInArt(join(dir, "art"));
  await mkdir(join(dir, "tmp"));
  for (const name of ["TMPDIR", "TEMP", "TMP"]) vi.stubEnv(name, join(dir, "tmp"));
  options = {
    engine: { name: "none", version: "0", render: () => Promise.reject(new Error("no engine")) },
    brand: HACKUDC_2027,
    brandRoots: { repo: findWorkspaceRoot(process.cwd()), files },
    port: 0,
  };
  lab = await startLab(options);
});
afterAll(async () => {
  await lab.close();
  vi.unstubAllEnvs();
  await rm(dir, { recursive: true, force: true });
});

type Answer = LabProblem & { id: string };

const at = (path: string) => new URL(path, lab.url).href;

async function post(path: string, body: string | Buffer) {
  const response = await fetch(at(path), { method: "POST", body });
  return { status: response.status, body: (await response.json()) as Answer };
}

const preview = (request: object, images: Record<string, string> = {}) =>
  post(
    "/api/preview",
    JSON.stringify({ request: { format: "story", locale: "gl", ...request }, images }),
  );

const folderOf = ({ id }: Answer) => `/preview/${id}/`;

const upload = async () => (await post("/api/images", PNG)).body.id;

/** `fetch` rewrites these paths and headers before sending them; this does not. */
const raw = (path: string, headers: Record<string, string> = {}, method = "GET") =>
  new Promise<number | undefined>((resolve, reject) => {
    const { hostname, port } = new URL(lab.url);
    httpRequest({ hostname, port, path, method, headers }, (response) => {
      response.resume();
      resolve(response.statusCode);
    })
      .on("error", reject)
      .end();
  });

const samplesOf = (template: CampaignTemplate) => ({
  template: template.id,
  fields: template.sampleFields ?? {},
  confirmedPublic: [...(template.reveals ?? [])],
});

describe("what the lab knows of a template", () => {
  it("lists every template with the fields and images it declares", async () => {
    const { templates, formats, locales } = (await (
      await fetch(at("/api/catalog"))
    ).json()) as LabCatalog;
    const listed = [...TEMPLATES.values()].filter(({ id }) => id !== "design");
    expect(templates).toEqual(listed.map(describeTemplate));
    expect(Object.keys(formats)).toHaveLength(CAMPAIGN_FORMAT_IDS.length);
    expect(locales).toHaveLength(3);
    const winners = templates.find(({ id }) => id === "winners");
    expect(winners?.reveals).toEqual(["winners"]);
    expect(winners?.fields).toContainEqual({
      name: "members",
      required: false,
      maxLength: 120,
      values: null,
      sample: "",
      reveals: "member-names",
    });
  });

  it("opens a template that declares no samples with something in each required field", () => {
    const { fields, images } = describeTemplate({
      ...sampleTemplate,
      requiredFields: ["mainTitle", "level"],
      optionalFields: ["item2"],
      requiredImages: ["photo"],
      fieldValues: { level: ["low", "high"] },
      sampleFields: undefined,
    });
    expect(fields.map(({ sample }) => sample)).toEqual(["Main title", "low", ""]);
    expect(images).toEqual([{ name: "photo", required: true }]);
  });

  it.each(
    [...TEMPLATES.values()].filter(({ sampleFields }) => sampleFields),
  )("previews $id with its own samples", async (template) => {
    const images = Object.fromEntries(
      await Promise.all(
        (template.requiredImages ?? []).map(async (name) => [name, await upload()]),
      ),
    );
    const { status, body } = await preview(samplesOf(template), images);
    expect(body).toEqual({ id: expect.stringMatching(/^[\da-f-]{36}$/) });
    expect(status).toBe(200);
  });
});

describe("the preview", () => {
  it("is the HTML the engine gets for the same request", async () => {
    let played = "";
    const engine: RenderEngine = {
      name: "recording",
      version: "1",
      async render({ projectDir, outPath }) {
        played = await readFile(join(projectDir, "index.html"), "utf8");
        await writeFile(outPath, "");
      },
    };
    const request = {
      template: "notice",
      format: "screen",
      locale: "gl",
      fields: { headline: "Cea <servida>", level: "info", cta: "example.com" },
    };
    await renderCampaign(
      { ...request, output: "png" },
      { ...options, engine, outPath: join(dir, "out", "x.png"), timeoutMs: 1000 },
    );
    const { body } = await preview(request);
    const response = await fetch(at(folderOf(body)));
    expect(await response.text()).toBe(played);
    expect(played).toContain("Cea &lt;servida&gt;");
  });

  it("serves the files the piece links, picked images included, and runs no scripts", async () => {
    const logo = await upload();
    const sponsor = TEMPLATES.get("sponsor") as CampaignTemplate;
    const { body } = await preview(samplesOf(sponsor), { logo });
    const page = await fetch(at(folderOf(body)));
    const html = await page.text();
    const links = [...new Set([...html.matchAll(/assets\/[\w.-]+/g)].map(([name]) => name))];
    expect(links.length).toBeGreaterThan(5);
    for (const link of links)
      expect((await fetch(at(folderOf(body) + link))).status, link).toBe(200);
    const picked = links.find((link) => link.endsWith("logo.png")) as string;
    const image = await fetch(at(folderOf(body) + picked));
    expect(image.headers.get("content-type")).toBe("image/png");
    expect(Buffer.from(await image.arrayBuffer())).toEqual(PNG);

    const policy = page.headers.get("content-security-policy");
    expect(policy).toContain("default-src 'none'");
    expect(policy).toContain("sandbox allow-same-origin");
    expect(policy).not.toContain("script");
  });

  it.each([
    ["an unknown field", { template: "sample", fields: { title: "a", b: "c" } }, { fields: ["b"] }],
    ["a missing field", { template: "sample", fields: {} }, { fields: ["title"] }],
    [
      "a text over the contract's limit",
      { template: "sample", fields: { title: "a".repeat(501) } },
      { fields: ["title"] },
    ],
    [
      "a text over the template's limit",
      { template: "notice", fields: { headline: "a".repeat(49), level: "info" } },
      { fields: ["headline"] },
    ],
    [
      "a value of its own",
      { template: "notice", fields: { headline: "a", level: "panic" } },
      { fields: ["level"] },
    ],
    [
      "a result nobody confirmed",
      { template: "winners", fields: { prize: "a", project: "b" } },
      { confirmedPublic: ["winners"] },
    ],
    [
      "no logo",
      { template: "sponsor", fields: { headline: "a", sponsor: "b" } },
      { images: ["logo"] },
    ],
    ["an unknown format", { template: "sample", format: "banner" }, { fields: [] }],
  ])("says which part of the request is wrong: %s", async (_, request, parts) => {
    const { status, body } = await preview(request);
    expect(status).toBe(422);
    expect(body.parts).toEqual(parts);
    expect(body.message).not.toMatch(/^[[{]/);
  });

  it("asks again for an image it no longer has", async () => {
    const sponsor = TEMPLATES.get("sponsor") as CampaignTemplate;
    const { status, body } = await preview(samplesOf(sponsor), { logo: "../../etc/passwd" });
    expect(status).toBe(422);
    expect(body).toEqual({
      message: "The lab no longer has logo: choose it again",
      parts: { images: ["logo"] },
    });
  });
});

describe("who can use the lab", () => {
  it("answers only on this computer, to its own page", async () => {
    const { host, port } = new URL(lab.url);
    expect(host).toBe(`127.0.0.1:${port}`);
    // Another address of this computer: a server listening on all of them would answer. Linux
    // refuses it at once and macOS never answers.
    const elsewhere = fetch(`http://127.0.0.2:${port}/`, { signal: AbortSignal.timeout(1000) });
    await expect(elsewhere).rejects.toThrow(/fetch failed|timeout/);
    expect(await raw("/", { Host: host })).toBe(200);
    expect(await raw("/", { Host: `localhost:${port}` })).toBe(200);
    expect(await raw("/", { Host: `lab.example.com:${port}` })).toBe(403);
    expect(await raw("/", { Host: "127.0.0.1" })).toBe(403);
    for (const origin of ["http://example.com", "null", `http://localhost:${port}`]) {
      expect(await raw("/api/preview", { Host: host, Origin: origin }, "POST"), origin).toBe(403);
      expect(await raw("/api/catalog", { Host: host, Origin: origin }), origin).toBe(403);
    }
  });

  it("serves nothing but its page and the files of a preview", async () => {
    const { body } = await preview({
      template: "notice",
      fields: { headline: "a", level: "info" },
    });
    const paths = [
      "/lab/server.ts",
      "/tsconfig.json",
      "/../server.ts",
      "/%2e%2e/server.ts",
      "/constructor",
      `${folderOf(body)}index.html`,
      `${folderOf(body)}assets`,
      `${folderOf(body)}assets/../../../package.json`,
      `${folderOf(body)}..%2f..%2fpackage.json`,
      `${folderOf(body)}%2fetc%2fpasswd`,
      "/preview/unknown/",
    ];
    for (const path of paths) expect(await raw(path), path).toBe(404);
    expect(await raw("/%", {})).toBe(400);
    expect(await raw("/", {}, "DELETE")).toBe(405);
  });
});

describe("picked images", () => {
  it("refuses what is not an image, or is too big, and keeps no copy", async () => {
    const before = await kept();
    expect(await post("/api/images", "<svg></svg>")).toEqual({
      status: 422,
      body: { message: "Image file is not a PNG, JPEG or WebP file", parts: {} },
    });
    const tooBig = await post("/api/images", Buffer.alloc(25 * 1024 * 1024 + 1));
    expect(tooBig).toMatchObject({ status: 413, body: { message: "The limit is 25 MB" } });
    expect(await kept()).toBe(before);
  });

  it("keeps the last twenty used and removes them all when it stops", async () => {
    const own = await startLab(options);
    const send = async () => {
      const response = await fetch(new URL("/api/images", own.url), { method: "POST", body: PNG });
      return ((await response.json()) as Answer).id;
    };
    const use = async (logo: string) => {
      const sponsor = TEMPLATES.get("sponsor") as CampaignTemplate;
      const response = await fetch(new URL("/api/preview", own.url), {
        method: "POST",
        body: JSON.stringify({
          request: { ...samplesOf(sponsor), format: "square", locale: "es" },
          images: { logo },
        }),
      });
      return response.status;
    };
    const before = await kept();
    const [first, second] = [await send(), await send()];
    for (let count = 2; count < 20; count += 1) await send();
    expect(await use(first)).toBe(200);
    await send();
    expect(await kept()).toBe(before + 20);
    expect(await use(first)).toBe(200);
    expect(await use(second)).toBe(422);

    await own.close();
    expect(await kept()).toBe(before);
    expect(await readdir(join(dir, "tmp"))).toHaveLength(1);
  });

  it("leaves no folder behind when the port is taken", async () => {
    const port = Number(new URL(lab.url).port);
    await expect(startLab({ ...options, port })).rejects.toThrow("EADDRINUSE");
    expect(await readdir(join(dir, "tmp"))).toHaveLength(1);
  });
});

async function kept(): Promise<number> {
  const files = await readdir(join(dir, "tmp"), { recursive: true, withFileTypes: true });
  return files.filter((file) => file.isFile()).length;
}
