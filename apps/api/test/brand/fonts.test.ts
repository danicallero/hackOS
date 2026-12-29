import "../campaigns/env.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { beforeAll, describe, expect, it } from "vitest";
import { readFont } from "../../src/modules/brand/font.js";
import { auditRows, reason } from "../campaigns/fixtures.js";
import { asUser, createUserWithCapabilities, useTestApp } from "../helpers.js";

const getApp = useTestApp();
const TITLE = "fonts.title";
const TAGS_AT = 12;
const ENTRY = 16;

let arimo: Buffer;
beforeAll(async () => {
  arimo = await readFile(join(process.cwd(), "assets/fonts/Arimo_700Bold.ttf"));
});

/** Where the directory of the font has the entry of a table. */
function entryOf(font: Buffer, tag: string): number {
  const at = font.indexOf(tag, TAGS_AT, "latin1");
  expect((at - TAGS_AT) % ENTRY).toBe(0);
  return at;
}

function renamedTable(font: Buffer, tag: string, name: string): Buffer {
  const copy = Buffer.from(font);
  copy.write(name, entryOf(copy, tag), "latin1");
  return copy;
}

const CAPITAL_A = 36;
/** Ę, which a font can lack. */
const OPTIONAL_LETTER = 264;

/** The same font with glyphs that each draw the next one twice, so the first draws 2^40 of them. */
function nestedGlyphs(font: Buffer, first: number): Buffer {
  const copy = Buffer.from(font);
  const table = (tag: string) => copy.readUInt32BE(entryOf(copy, tag) + 8);
  const [glyf, loca] = [table("glyf"), table("loca")];
  const isLong = copy.readInt16BE(table("head") + 50) === 1;
  const offsetOf = (glyph: number) =>
    isLong ? copy.readUInt32BE(loca + glyph * 4) : copy.readUInt16BE(loca + glyph * 2) * 2;
  const bytesUsed = 22;
  for (let glyph = first; glyph < first + 40; glyph++) {
    const start = offsetOf(glyph);
    expect(offsetOf(glyph + 1) - start).toBeGreaterThanOrEqual(bytesUsed);
    copy.writeInt16BE(-1, glyf + start);
    // Two components without offset; 0x20 says that another one follows.
    for (const [index, flags] of [0x22, 0x02].entries()) {
      const component = glyf + start + 10 + index * 6;
      copy.writeUInt16BE(flags, component);
      copy.writeUInt16BE(glyph + 1, component + 2);
      copy.writeUInt16BE(0, component + 4);
    }
  }
  return copy;
}

/** The same font with letters only from space to tilde. */
function asciiOnly(font: Buffer): Buffer {
  const spaceGlyph = 3;
  const cmap = Buffer.alloc(40);
  // Version 0 and one Unicode subtable, at byte 12: format 12 with one group.
  for (const [index, value] of [0, 1, 3, 10].entries()) cmap.writeUInt16BE(value, index * 2);
  cmap.writeUInt32BE(12, 8);
  cmap.writeUInt16BE(12, 12);
  for (const [index, value] of [28, 0, 1, 32, 126, spaceGlyph].entries()) {
    cmap.writeUInt32BE(value, 16 + index * 4);
  }
  const copy = Buffer.concat([font, cmap]);
  const entry = entryOf(copy, "cmap");
  copy.writeUInt32BE(font.length, entry + 8);
  copy.writeUInt32BE(cmap.length, entry + 12);
  return copy;
}

async function put(slot: string, bytes: Buffer) {
  const headers = asUser(await createUserWithCapabilities([CAPABILITIES.BRAND_MANAGE]));
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(bytes)]), "anything.bin");
  const app = await getApp();
  const url = `/api/brand/files/${slot}`;
  const res = await app.inject({ method: "PUT", url, headers, payload: form });
  return { res, read: () => app.inject({ method: "GET", url, headers }) };
}

describe("an edition's typefaces (#2138, H53)", () => {
  it("stores one as it came and gives it back", async () => {
    const { res, read } = await put(TITLE, arimo);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      ...{ slot: TITLE, mimeType: "font/ttf", width: null, height: null },
      sizeBytes: arimo.length,
    });
    const file = await read();
    expect(file.headers["content-type"]).toBe("font/ttf");
    expect(file.rawPayload.equals(arimo)).toBe(true);
    expect(await auditRows(TITLE, "brand_file")).toMatchObject([{ action: "uploaded" }]);
  });

  it("refuses what a piece cannot be drawn and measured with", async () => {
    const outlines = entryOf(arimo, "glyf");
    const cut = arimo.subarray(0, arimo.readUInt32BE(outlines + 8) + 100);
    const refused = {
      drawing: Buffer.from("<svg/>"),
      packed: Buffer.concat([Buffer.from("wOF2"), arimo.subarray(4)]),
      signature: arimo.subarray(0, 4),
      variable: renamedTable(arimo, "gasp", "fvar"),
      cut,
    };
    for (const [name, bytes] of Object.entries(refused)) {
      expect([name, await readFont(bytes)]).toEqual([name, { problem: "unsupported" }]);
    }
    for (const tag of ["OS/2", "cmap", "head", "hhea", "hmtx", "maxp", "name", "post"]) {
      const bytes = renamedTable(arimo, tag, "xxxx");
      expect([tag, await readFont(bytes)]).toEqual([tag, { problem: "unsupported" }]);
    }
    const { res } = await put(TITLE, refused.variable);
    expect([res.statusCode, reason(res)]).toEqual([400, "brand_font_unsupported"]);
    // Each font starts a process of its own.
  }, 60_000);

  it("stops reading a font that would take hours, and answers others meanwhile", async () => {
    let longestWait = 0;
    let last = performance.now();
    const clock = setInterval(() => {
      longestWait = Math.max(longestWait, performance.now() - last);
      last = performance.now();
    }, 10);
    const readings = await Promise.all([readFont(nestedGlyphs(arimo, CAPITAL_A)), readFont(arimo)]);
    clearInterval(clock);
    expect(readings).toEqual([{ problem: "unsupported" }, { mimeType: "font/ttf" }]);
    expect(longestWait).toBeLessThan(1000);
  });

  it("reads every glyph, also those of characters that a font can lack", async () => {
    expect(await readFont(nestedGlyphs(arimo, OPTIONAL_LETTER))).toEqual({
      problem: "unsupported",
    });
  });

  it("says which characters a font lacks", async () => {
    const { res } = await put("fonts.textBold", asciiOnly(arimo));
    expect([res.statusCode, reason(res)]).toEqual([400, "brand_font_incomplete"]);
    const { characters } = res.json().error.details;
    expect(characters.split(" ")).toEqual(expect.arrayContaining(["ñ", "Á", "¿"]));
    expect(characters).not.toContain("a");
  });

  it("does not take a font for a drawing, nor a drawing for a font", async () => {
    expect(reason((await put("characters.emilia", arimo)).res)).toBe("brand_file_unsupported");
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>');
    expect(reason((await put(TITLE, svg)).res)).toBe("brand_font_unsupported");
  });
});
