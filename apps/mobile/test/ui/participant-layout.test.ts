import { participantLayout, readingColumn } from "@/theme/layout-participant";
import { PANE_BAR_INSET } from "@/theme/screen-title";

/** H55: single-column pages stay readable on tablet and Mac windows. */
describe("participantLayout", () => {
  const MAC = 2380;
  const IPAD = 1180;

  it.each([
    "list",
    "detail",
  ] as const)("keeps a %s in the readable column on a wide window", (kind) => {
    const layout = participantLayout(MAC, 1, kind);
    expect(layout.columnWidth).toBe(960);
    expect(layout.content).toMatchObject({ alignSelf: "center", maxWidth: 960 });
  });

  it("lets a grid use the whole expanded window", () => {
    expect(participantLayout(MAC, 1, "grid").columnWidth).toBe(MAC);
    expect(participantLayout(IPAD, 1, "grid").columnWidth).toBe(IPAD);
  });

  it("starts a form under a leading title, and centers it under a centered one", () => {
    expect(participantLayout(MAC, 1, "form").content.alignSelf).toBe("flex-start");
    expect(participantLayout(MAC, 1, "form", true).content.alignSelf).toBe("center");
  });

  it("leaves compact windows unchanged", () => {
    const layout = participantLayout(390, 1, "list");
    expect(layout.columnWidth).toBe(390);
    expect(layout.content.alignSelf).toBe("center");
  });
});

describe("readingColumn (H55)", () => {
  it("stops every list at the reading width, on expanded windows too", () => {
    for (const [width, maxWidth, gutter] of [
      [390, 720, 16],
      [820, 720, 24],
      [1400, 960, 32],
    ] as const) {
      expect(readingColumn(width).content).toMatchObject({
        maxWidth,
        paddingHorizontal: gutter,
        width: "100%",
      });
    }
  });

  it("stands in the middle of every window", () => {
    for (const [width, lead] of [
      [390, 16],
      [820, 74],
      [1180, 142],
    ] as const) {
      const column = readingColumn(width);
      expect(column.content.alignSelf).toBe("center");
      expect(column.lead).toBe(lead);
    }
  });

  it("starts at the leading edge of a list pane", () => {
    expect(readingColumn(1180, { pane: "drawn" }).lead).toBe(32);
    // A native pane already stands in from the window's edge.
    expect(readingColumn(1180, { pane: "native" }).lead + PANE_BAR_INSET).toBe(32);
  });
});
