import "./env.js";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import type { CampaignPieceVariant } from "@hackos/shared/campaigns";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { putObject } from "../../src/lib/storage.js";
import { asUser, createUser, useTestApp } from "../helpers.js";
import { campaignFiles } from "./files.js";
import { type Headers, ONE_PNG, renderWorld, work } from "./render-fixtures.js";
import { type Answer, setRenderConfig } from "./render-server.js";

const getApp = useTestApp();
const { ask, asked, call, producerWithPiece, read, server } = renderWorld(getApp);
const { uploaded } = campaignFiles(getApp);

const draws: Answer = (res) =>
  res
    .writeHead(200, { "content-type": "application/json" })
    .end(JSON.stringify({ html: "<p>A piece</p>", stillAtSeconds: 4 }));

const svg = (inside: string) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20">${inside}</svg>`);
const DRAWN = svg('<rect x="10" y="5" width="20" height="10" fill="#c33"/>');

const square = (background: string) =>
  sharp({ create: { width: 60, height: 60, channels: 3, background } });

let stored = 0;
async function logoAddress(bytes: Buffer, type = "image/svg+xml") {
  stored += 1;
  return putObject(`enterprises/1/logo-test-${process.pid}-${stored}`, bytes, type);
}

async function collaborator(
  name: string,
  {
    logo = DRAWN,
    position = null,
    kind = "collaborator",
    visibility = "visible",
  }: {
    logo?: Buffer | string | null;
    position?: number | null;
    kind?: string;
    visibility?: string;
  } = {},
): Promise<number> {
  const address = Buffer.isBuffer(logo) ? await logoAddress(logo) : logo;
  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO enterprises (name, kind, visibility, position, logo_url)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [name, kind, visibility, position, address],
  );
  return (rows[0] as { id: number }).id;
}

const poster = (changes: Partial<CampaignPieceVariant> = {}): CampaignPieceVariant => ({
  ...{ fields: { headline: "Abrimos" }, images: {} },
  ...changes,
});
const posterPiece = (changes?: Partial<CampaignPieceVariant>) =>
  producerWithPiece({ template: "announcement", content: { es: poster(changes) } });

const preview = (headers: Headers, piece: string, variant = poster(), format = "square") =>
  call(headers, "POST", `${piece}/preview`, { language: "es", format, variant });

async function drawnLogos(headers: Headers, piece: string, variant?: CampaignPieceVariant) {
  server().next(draws);
  const res = await preview(headers, piece, variant);
  expect(res.statusCode, res.body).toBe(200);
  const { images } = server().jobs.at(-1) as { images: Record<string, string> };
  return Object.fromEntries(
    Object.entries(images).map(([name, base64]) => [name, Buffer.from(base64, "base64")]),
  );
}

describe("the collaborators of a piece (#2207)", () => {
  it("draws the visible ones of Empresas in their order, and no sponsor", async () => {
    const { headers, piece } = await posterPiece();
    const red = await square("#c33").png().toBuffer();
    await collaborator("Second", { position: 2 });
    await collaborator("First", { position: 1, logo: red });
    await collaborator("Hidden", { visibility: "hidden" });
    await collaborator("Sponsor", { kind: "sponsor" });
    const logos = await drawnLogos(headers, piece);
    expect(Object.keys(logos)).toEqual(["collaborator1", "collaborator2"]);
    expect((await sharp(logos.collaborator1).metadata()).format).toBe("jpeg");
    expect((await sharp(logos.collaborator2).metadata()).format).toBe("png");
  });

  it("says the level of each sponsor, and makes the file again when one changes (H45)", async () => {
    const content = { es: { fields: { headline: "Lo hacen posible" }, images: {} } };
    const { headers, piece } = await producerWithPiece({ template: "sponsors", content });
    const second = await collaborator("Second", { kind: "sponsor" });
    const first = await collaborator("First", { kind: "sponsor" });
    await pool.query("UPDATE enterprises SET priority = 3 WHERE id = $1", [second]);
    await pool.query("UPDATE enterprises SET priority = 1 WHERE id = $1", [first]);
    await drawnLogos(headers, piece, content.es);
    const fieldsOf = (index: number) => server().jobs.at(index)?.request.fields;
    expect(fieldsOf(-1)).toMatchObject({ levels: "1,3" });

    const slots = ["illustrations.gallery5", "illustrations.windowSide"];
    expect(Object.keys(server().jobs.at(-1)?.brand ?? {})).toEqual(expect.arrayContaining(slots));

    const [made] = await asked(headers, piece, ONE_PNG);
    await work();
    expect(fieldsOf(-1)).toMatchObject({ levels: "1,3" });
    expect(Object.keys(server().jobs.at(-1)?.brand ?? {})).toEqual(expect.arrayContaining(slots));
    expect((await asked(headers, piece, ONE_PNG))[0]?.id).toBe(made?.id);
    await pool.query("UPDATE enterprises SET priority = 2 WHERE id = $1", [first]);
    expect((await asked(headers, piece, ONE_PNG))[0]?.id).not.toBe(made?.id);
  });

  it("lists every company of the edition, saying which ones are hidden (H45)", async () => {
    const { headers } = await posterPiece();
    const shown = await collaborator("Shown", { position: 1 });
    const hidden = await collaborator("Hidden", { kind: "sponsor", visibility: "hidden" });
    const res = await call(headers, "GET", "/companies");
    expect(res.json().items).toMatchObject(
      expect.arrayContaining([
        expect.objectContaining({ enterpriseId: shown, kind: "collaborator", isPublic: true }),
        expect.objectContaining({ enterpriseId: hidden, kind: "sponsor", isPublic: false }),
      ]),
    );
    const outsider = await createUser();
    expect((await call(asUser(outsider), "GET", "/companies")).statusCode).toBe(403);
  });

  it("keeps with the file which companies it shows, until all of them are public (H45)", async () => {
    const { headers, id, piece } = await posterPiece();
    const secret = await collaborator("Secret", { visibility: "hidden" });
    const saved = await call(headers, "POST", `${piece}/versions`, {
      ...{ basedOn: 1, templateVersion: CAMPAIGN_TEMPLATES.announcement.version },
      content: { es: poster({ companies: [secret] }) },
    });
    expect(saved.statusCode, saved.body).toBe(201);
    const [render] = await asked(headers, piece, ONE_PNG, 2);
    await work();
    const { assetId } = await read(headers, `/${id}/renders/${render?.id}`);
    const asset = { id: assetId as number, origin: "generated" as const };
    const { showsHiddenCompany } = await import("../../src/modules/campaigns/companies.js");
    expect(await showsHiddenCompany(pool, asset)).toBe(true);
    await pool.query("UPDATE enterprises SET visibility = 'visible'");
    expect(await showsHiddenCompany(pool, asset)).toBe(false);
  });

  it("does not take the ones of another edition", async () => {
    const { headers, piece } = await posterPiece();
    const id = await collaborator("Other");
    await pool.query(
      "INSERT INTO editions (event_key, name, status) VALUES ('other', 'Other', 'active')",
    );
    await pool.query("UPDATE enterprises SET event_key = 'other' WHERE id = $1", [id]);
    expect(await drawnLogos(headers, piece)).toEqual({});
  });

  it("draws only the chosen ones, still in the order of Empresas", async () => {
    const { headers, piece } = await posterPiece();
    const first = await collaborator("First", { position: 1 });
    await collaborator("Left out", { position: 2, logo: null });
    const last = await collaborator("Last", { position: 3 });
    const chosen = poster({ companies: [last, first, 999_999] });
    expect(Object.keys(await drawnLogos(headers, piece, chosen))).toHaveLength(2);
    expect(await drawnLogos(headers, piece, poster({ companies: [] }))).toEqual({});
  });

  it("says whose logo is missing or cannot be read, and queues nothing", async () => {
    const { headers, piece } = await posterPiece();
    const missing = await collaborator("No logo", { logo: null });
    const refused = await ask(headers, piece);
    expect(refused.statusCode).toBe(409);
    expect(refused.json().error.details).toEqual({
      code: "campaign_company_logo",
      companies: [{ id: missing, name: "No logo", reason: "missing" }],
    });
    expect((await pool.query("SELECT id FROM campaign_renders")).rows).toEqual([]);

    await pool.query("DELETE FROM enterprises");
    const ids = [
      await collaborator("Reaches out", { logo: svg('<image href="https://example.com/a.png"/>') }),
      await collaborator("Not an image", { logo: Buffer.from("hello") }),
      await collaborator("Elsewhere", { logo: "https://example.com/logo.png" }),
      await collaborator("A private file", {
        logo: await putObject(`campaigns/1/private-${process.pid}`, DRAWN, "image/svg+xml"),
      }),
    ];
    for (const res of [await preview(headers, piece), await ask(headers, piece)]) {
      expect(res.statusCode).toBe(409);
      expect(res.json().error.details.companies).toMatchObject(
        ids.map((id) => ({ id, reason: "unreadable" })),
      );
    }
    expect((await pool.query("SELECT id FROM campaign_renders")).rows).toEqual([]);
    expect(server().jobs).toEqual([]);
  });

  it("needs no logo for a link preview or another template", async () => {
    const { headers, piece } = await posterPiece();
    await collaborator("No logo", { logo: null });
    server().next(draws);
    expect((await preview(headers, piece, poster(), "link-preview")).statusCode).toBe(200);
    expect(server().jobs[0]?.images).toEqual({});
  });

  it("refuses more than fit until some are chosen", async () => {
    const { headers, piece } = await posterPiece();
    const ids: number[] = [];
    for (let index = 0; index < 13; index += 1) ids.push(await collaborator(`C${index}`));
    const res = await ask(headers, piece);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.details).toEqual({ code: "campaign_company_limit", limit: 12 });
    const some = poster({ companies: ids.slice(0, 12) });
    expect(Object.keys(await drawnLogos(headers, piece, some))).toHaveLength(12);
  });

  it("makes the file again once a logo, the order or the list changes, and not before", async () => {
    const { headers, id, piece } = await posterPiece();
    const one = await collaborator("One");
    const made = async () => {
      const [render] = await asked(headers, piece);
      await work();
      expect(await read(headers, `/${id}/renders/${render?.id}`)).toMatchObject({
        status: "succeeded",
      });
      return render?.id;
    };
    const first = await made();
    expect(await made()).toBe(first);
    await pool.query("UPDATE enterprises SET logo_url = $2 WHERE id = $1", [
      ...[one, await logoAddress(DRAWN)],
    ]);
    const second = await made();
    expect(second).not.toBe(first);
    await collaborator("Two");
    const third = await made();
    expect(third).not.toBe(second);
    await pool.query("UPDATE enterprises SET position = 5 WHERE id = $1", [one]);
    await pool.query("UPDATE enterprises SET position = 1 WHERE id <> $1", [one]);
    expect(await made()).not.toBe(third);
  });

  it("gives up when a logo is taken away while the piece waits", async () => {
    const { headers, id, piece } = await posterPiece();
    await collaborator("One");
    const [render] = await asked(headers, piece, ONE_PNG);
    await pool.query("UPDATE enterprises SET logo_url = NULL");
    await work();
    expect(await read(headers, `/${id}/renders/${render?.id}`)).toMatchObject({
      ...{ status: "failed", error: "campaign_company_logo" },
    });
    expect(server().jobs).toEqual([]);
    setRenderConfig();
  });
});

describe("the templates of sponsors (#2207)", () => {
  const fields = { headline: "Gracias" };
  const thanks = (changes: Partial<CampaignPieceVariant> = {}) =>
    producerWithPiece({
      ...{ template: "sponsors", content: { es: { fields, images: {}, ...changes } } },
    });
  const welcome = (companies?: number[]): CampaignPieceVariant => ({
    ...{ fields: { headline: "Hola", sponsor: "Acme" }, images: {} },
    ...(companies && { companies }),
  });
  const welcomePiece = () => producerWithPiece({ template: "sponsor", content: { es: welcome() } });
  const problems = (res: Awaited<ReturnType<typeof ask>>) => {
    expect(res.statusCode, res.body).toBe(400);
    return res
      .json()
      .error.details.problems.map(({ name, reason }: { name: string; reason: string }) => [
        name,
        reason,
      ]);
  };

  it("thanks every visible sponsor, and no collaborator", async () => {
    const { headers, piece } = await thanks();
    for (const name of ["One", "Two", "Three"]) await collaborator(name, { kind: "sponsor" });
    await collaborator("Hidden", { kind: "sponsor", visibility: "hidden" });
    await collaborator("Collaborator");
    const variant = { fields, images: {} };
    const logos = await drawnLogos(headers, piece, variant);
    expect(Object.keys(logos)).toEqual(["logo1", "logo2", "logo3"]);
    server().next(draws);
    const small = await preview(headers, piece, variant, "link-preview");
    expect(small.statusCode, small.body).toBe(200);
    const { images } = server().jobs.at(-1) as { images: object };
    expect(Object.keys(images)).toHaveLength(3);
    expect((await ask(headers, piece)).statusCode).toBe(202);
  });

  it("still needs two logos, from Empresas or uploaded", async () => {
    const { headers, piece } = await thanks();
    await collaborator("Alone", { kind: "sponsor" });
    expect(problems(await ask(headers, piece))).toEqual([["logo2", "missing"]]);
  });

  it("uses the uploaded logos when there are any", async () => {
    const { headers, id, piece } = await thanks();
    for (const name of ["One", "Two"]) await collaborator(name, { kind: "sponsor", logo: null });
    const { id: logo } = await uploaded(headers, id);
    const variant = { fields, images: { logo1: logo, logo2: logo } };
    expect(Object.keys(await drawnLogos(headers, piece, variant))).toEqual(["logo1", "logo2"]);
  });

  it("takes the logo for dark backgrounds on a dark card, and the normal one without it", async () => {
    const { headers, piece } = await thanks();
    const [red, blue] = await Promise.all(
      ["#c33", "#239"].map((color) => square(color).png().toBuffer()),
    );
    const both = await collaborator("Both", { kind: "sponsor", logo: red, position: 1 });
    await collaborator("Only one", { kind: "sponsor", logo: red, position: 2 });
    await pool.query("UPDATE enterprises SET logo_negative_url = $2 WHERE id = $1", [
      ...[both, await logoAddress(blue as Buffer, "image/png")],
    ]);
    const dark = { fields: { ...fields, logoSurface: "dark" }, images: {} };
    const redness = async (variant: CampaignPieceVariant) => {
      const { logo1, logo2 } = await drawnLogos(headers, piece, variant);
      const means = [logo1, logo2].map(async (logo) => {
        const [r, , b] = (await sharp(logo).stats()).channels;
        return (r?.mean ?? 0) > (b?.mean ?? 0);
      });
      return Promise.all(means);
    };
    expect(await redness({ fields, images: {} })).toEqual([true, true]);
    expect(await redness(dark)).toEqual([false, true]);
  });

  it("welcomes the chosen company, sponsor or collaborator, and never picks one", async () => {
    const { headers, piece } = await welcomePiece();
    const sponsor = await collaborator("Acme", { kind: "sponsor" });
    const other = await collaborator("Friend");
    const hidden = await collaborator("Secret", { kind: "sponsor", visibility: "hidden" });
    expect(problems(await ask(headers, piece))).toEqual([["logo", "missing"]]);
    for (const id of [sponsor, other, hidden]) {
      expect(Object.keys(await drawnLogos(headers, piece, welcome([id])))).toEqual(["logo"]);
    }
    const two = await preview(headers, piece, welcome([sponsor, other]));
    expect(two.json().error.details).toEqual({ code: "campaign_company_limit", limit: 1 });
  });
});

describe("a logo of Empresas in a piece (#2207)", () => {
  const readLogo = async (bytes: Buffer) => {
    const { readLogo } = await import("../../src/modules/campaigns/company-logo.js");
    const logo = await readLogo(bytes);
    return logo && (await sharp(logo).metadata());
  };

  it("loses its empty margins, whether they are clear or white", async () => {
    const clear = await readLogo(DRAWN);
    expect(clear?.format).toBe("png");
    expect((clear?.width ?? 0) / (clear?.height ?? 1)).toBeCloseTo(2, 1);
    expect(clear?.width).toBeGreaterThan(700);
    const mark = await square("#239").png().toBuffer();
    const onWhite = await sharp({
      create: { width: 300, height: 200, channels: 3, background: "#ffffff" },
    })
      .composite([{ input: mark }])
      .jpeg()
      .toBuffer();
    const white = await readLogo(onWhite);
    expect(white?.format).toBe("jpeg");
    expect(white?.width).toBeLessThan(80);
    expect(white?.height).toBeLessThan(80);
  });

  it("keeps the background of one drawn on a color", async () => {
    const mark = await square("#ffffff").png().toBuffer();
    const onBlue = await sharp({
      create: { width: 300, height: 200, channels: 3, background: "#239" },
    })
      .composite([{ input: mark }])
      .png()
      .toBuffer();
    expect(await readLogo(onBlue)).toMatchObject({ format: "jpeg", width: 300, height: 200 });
  });

  it.each([
    ["none", ""],
    ["the one of its view box", 'width="40" height="20"'],
    ["millimeters", 'width="200mm" height="100mm"'],
    ["points", 'width="200pt" height="100pt"'],
    ["inches", 'width="2in" height="1in"'],
    ["a style", 'style="stroke-width:0;width:200mm;height:100mm"'],
    ["a percentage", 'width="100%" height="100%"'],
    ["a large one", 'width="2000" height="1000"'],
    ["a small one", 'width="20" height="10"'],
  ])("draws an SVG as large whatever its size: %s", async (_name, size) => {
    const sized = DRAWN.toString().replace("<svg ", `<svg ${size} `);
    expect(await readLogo(Buffer.from(sized))).toMatchObject({
      ...{ format: "png", width: 1000, height: 500 },
    });
  });

  it("keeps the color that an SVG gives to all of it", async () => {
    const plain = '<rect width="40" height="20"/></svg>';
    const blue = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 20" style="fill:#00f;width:9mm">${plain}`;
    const { readLogo: read } = await import("../../src/modules/campaigns/company-logo.js");
    const { dominant } = await sharp((await read(Buffer.from(blue))) as Buffer).stats();
    expect(dominant.b).toBeGreaterThan(200);
  });

  it("refuses one with words, which the server cannot draw, and an empty one", async () => {
    expect(await readLogo(svg('<rect width="9" height="9"/><text y="9">Acme</text>'))).toBeNull();
    expect(await readLogo(svg(""))).toBeNull();
  });

  it("takes a GIF and a WebP", async () => {
    expect(await readLogo(await square("#c33").gif().toBuffer())).toMatchObject({ width: 60 });
    expect(await readLogo(await square("#c33").webp().toBuffer())).toMatchObject({ width: 60 });
  });
});
