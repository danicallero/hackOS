import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  EMILIA_ART,
  EMILIA_FRIENDS,
  EMILIA_STANDING,
  GENERIC_LOST_ART,
  LOST_MAP_VARIANT,
  type MascotArtKind,
} from "@hackos/shared/mascot-art";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

async function render(kind: MascotArtKind, brand: boolean) {
  vi.resetModules();
  vi.doMock("@/lib/brand-artwork", () => ({
    BRAND_ARTWORK: brand ? { emptyArt: EMILIA_ART } : null,
  }));
  const { EmptyArt } = await import("./empty-art");
  return renderToStaticMarkup(<EmptyArt kind={kind} />);
}

const BEAK = "M50.5 13.5q4-2.5 8 0";

describe("EmptyArt brand gate (H55)", () => {
  afterEach(() => vi.doUnmock("@/lib/brand-artwork"));

  it("draws the mascot for every kind, as the app does", async () => {
    const kinds = Object.keys(EMILIA_ART) as MascotArtKind[];
    vi.resetModules();
    vi.doMock("@/lib/brand-artwork", () => ({ BRAND_ARTWORK: { emptyArt: EMILIA_ART } }));
    const { EmptyArt, EMPTY_ART_KINDS } = await import("./empty-art");
    expect([...EMPTY_ART_KINDS].sort()).toEqual([...kinds].sort());
    for (const kind of kinds)
      expect(renderToStaticMarkup(<EmptyArt kind={kind} variant={0} />), kind).toContain(
        EMILIA_ART[kind][0],
      );
  });

  it("takes turns between the trophy, the map and the magnifier for missing challenges (H45)", async () => {
    vi.resetModules();
    vi.doMock("@/lib/brand-artwork", () => ({ BRAND_ARTWORK: { emptyArt: EMILIA_ART } }));
    const { EmptyArt, emptyArtVariants } = await import("./empty-art");
    expect(emptyArtVariants("challenges")).toBe(3);
    const drawings = [0, 1, 2].map((variant) =>
      renderToStaticMarkup(<EmptyArt kind="challenges" variant={variant} />),
    );
    expect(drawings[0]).toContain(EMILIA_ART.trophy[0]);
    expect(drawings[1]).toContain(EMILIA_ART.lost[LOST_MAP_VARIANT]);
    expect(drawings[2]).toContain(EMILIA_ART.search[0]);
  });

  it("takes turns between the technical drawings for what could not load", () => {
    expect(EMILIA_ART.unplugged).toHaveLength(3);
    expect(EMILIA_ART.unplugged).toContain(EMILIA_ART.robotConfused[0]);
    expect(EMILIA_ART.unplugged).toContain(EMILIA_ART.rack[0]);
  });

  it("fills every shared drawing with a colour the theme has", () => {
    const theme = readFileSync(resolve(process.cwd(), "src/styles/theme.css"), "utf8");
    const art = JSON.stringify([EMILIA_ART, EMILIA_FRIENDS, EMILIA_STANDING, GENERIC_LOST_ART]);
    const names = new Set([...art.matchAll(/var\((--[\w-]+)\)/g)].map(([, name]) => name));
    expect(names.size).toBeGreaterThan(0);
    for (const name of names) expect(theme, name).toContain(`${name}:`);
  });

  it("draws the generic art without brand artwork", async () => {
    for (const kind of ["inbox", "schedule", "lost"] as const) {
      const drawing = await render(kind, false);
      expect(drawing).toContain('fill="var(--muted)"');
      expect(drawing).not.toContain(BEAK);
    }
  });
});
