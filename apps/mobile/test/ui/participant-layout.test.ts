import { participantLayout } from "@/theme/layout-participant";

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
