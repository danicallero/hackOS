/** The raw outline a TrueType font draws for a codepoint. */
export function glyphOutline(font: Buffer, codepoint: number): string {
  const tables = new Map<string, number>();
  for (let i = 0; i < font.readUInt16BE(4); i++) {
    const record = 12 + i * 16;
    tables.set(font.toString("latin1", record, record + 4), font.readUInt32BE(record + 8));
  }
  const glyph = glyphIndex(font, tables.get("cmap")!, codepoint);
  const long = font.readInt16BE(tables.get("head")! + 50) === 1;
  const loca = tables.get("loca")!;
  const offset = (index: number) =>
    long ? font.readUInt32BE(loca + index * 4) : font.readUInt16BE(loca + index * 2) * 2;
  const glyf = tables.get("glyf")!;
  const start = glyf + offset(glyph);
  const end = glyf + offset(glyph + 1);
  if (start === end) return "";
  const contours = font.readInt16BE(start);
  // Past the bounding box and the hinting instructions, which differ between builds of one shape.
  const lengthAt = start + 10 + contours * 2;
  const points = lengthAt + 2 + font.readUInt16BE(lengthAt);
  let padded = end;
  while (padded > points && font[padded - 1] === 0) padded--;
  return font.toString("hex", start, lengthAt) + font.toString("hex", points, padded);
}

function glyphIndex(font: Buffer, cmap: number, codepoint: number): number {
  for (let i = 0; i < font.readUInt16BE(cmap + 2); i++) {
    const table = cmap + font.readUInt32BE(cmap + 8 + i * 8);
    const format = font.readUInt16BE(table);
    if (format === 12) {
      for (let group = 0; group < font.readUInt32BE(table + 12); group++) {
        const at = table + 16 + group * 12;
        const first = font.readUInt32BE(at);
        if (codepoint >= first && codepoint <= font.readUInt32BE(at + 4))
          return font.readUInt32BE(at + 8) + codepoint - first;
      }
    }
    if (format === 4) {
      const segments = font.readUInt16BE(table + 6);
      for (let segment = 0; segment < segments; segment += 2) {
        const at = table + 14 + segment;
        const last = font.readUInt16BE(at);
        const first = font.readUInt16BE(at + segments + 2);
        if (codepoint < first || codepoint > last) continue;
        const delta = font.readUInt16BE(at + segments * 2 + 2);
        const rangeAt = at + segments * 3 + 2;
        const range = font.readUInt16BE(rangeAt);
        const index = range
          ? font.readUInt16BE(rangeAt + range + (codepoint - first) * 2)
          : codepoint;
        return (index + delta) % 0x10000;
      }
    }
  }
  throw new Error(`No glyph for U+${codepoint.toString(16)}`);
}
