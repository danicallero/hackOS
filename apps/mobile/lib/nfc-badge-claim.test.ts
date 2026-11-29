import Constants from "expo-constants";
import {
  buildClaimPages,
  claimPackageName,
  type TagPageIo,
  writeBadgeClaim,
} from "./nfc-badge-claim";

jest.mock("expo-constants", () => ({ __esModule: true, default: { expoConfig: null } }));

const text = (value: string) => Array.from(value, (char) => char.charCodeAt(0));

/** A tag whose user pages (4+) start blank; `corrupt` flips a byte on read-back. */
function fakeTag(options: { corrupt?: number } = {}) {
  const pages = new Map<number, number[]>();
  const writes: number[] = [];
  const io: TagPageIo = {
    async writePage(page, data) {
      writes.push(page);
      pages.set(page, data);
    },
    async readPages(page) {
      const bytes = [0, 1, 2, 3].flatMap((offset) => pages.get(page + offset) ?? [0, 0, 0, 0]);
      if (options.corrupt === page) bytes[0] = (bytes[0]! + 1) & 0xff;
      return bytes;
    },
  };
  return { io, pages, writes };
}

describe("badge claim NDEF message (H22-H26)", () => {
  it("encodes one external-type record holding the Android Application Record", () => {
    const flat = buildClaimPages("es.hackudc.app").flat();
    const type = text("android.com:pkg");
    const payload = text("es.hackudc.app");
    const record = [0xd4, type.length, payload.length, ...type, ...payload];
    expect(flat.slice(0, 2 + record.length)).toEqual([0x03, record.length, ...record]);
    expect(flat[2 + record.length]).toBe(0xfe);
    // Padded with zeros to whole four-byte pages.
    expect(flat.length % 4).toBe(0);
    expect(flat.slice(3 + record.length).every((byte) => byte === 0)).toBe(true);
    expect(buildClaimPages("es.hackudc.app").every((page) => page.length === 4)).toBe(true);
  });

  it("writes the header page last so an interrupted write leaves the tag blank", async () => {
    const { io, writes, pages } = fakeTag();
    await writeBadgeClaim(io, "es.hackudc.app");
    const expected = buildClaimPages("es.hackudc.app");
    expect(writes).toEqual(expected.map((_, index) => 4 + index).reverse());
    expect(writes.at(-1)).toBe(4);
    expected.forEach((page, index) => {
      expect(pages.get(4 + index)).toEqual(page);
    });
  });

  it("fails when the read-back differs from what was written, including later page groups", async () => {
    // A long package spans more than one four-page read.
    const longPackage = "es.hackudc.mobile.with.a.long.package.name";
    expect(buildClaimPages(longPackage).length).toBeGreaterThan(4);
    await expect(writeBadgeClaim(fakeTag({ corrupt: 4 }).io, longPackage)).rejects.toThrow(
      "scannerNfcWriteFailed",
    );
    await expect(writeBadgeClaim(fakeTag({ corrupt: 8 }).io, longPackage)).rejects.toThrow(
      "scannerNfcWriteFailed",
    );
    await expect(writeBadgeClaim(fakeTag().io, longPackage)).resolves.toBeUndefined();
  });

  describe("claimPackageName", () => {
    const withPackage = (id: string | undefined) => {
      (Constants as { expoConfig: unknown }).expoConfig = { android: { package: id } };
    };

    it("claims the release package from a debug build", () => {
      withPackage("es.hackudc.app.debug");
      expect(claimPackageName()).toBe("es.hackudc.app");
    });

    it("keeps a release package as is", () => {
      withPackage("es.hackudc.app");
      expect(claimPackageName()).toBe("es.hackudc.app");
    });

    it("refuses to write a claim without a package", () => {
      withPackage(undefined);
      expect(() => claimPackageName()).toThrow("scannerNfcWriteFailed");
    });
  });
});
