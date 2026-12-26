import { isScannerPath } from "./scanner-path";

it("covers the screens that mount a camera or NFC reader under every tab", () => {
  for (const path of [
    "/scan",
    "/scan/person/4",
    "/activities/12",
    "/activities/person/4",
    "/activities/person/presence/4",
    "/others/person/4",
    "/others/person/presence/4",
    "/scan/person/presence/4",
  ]) {
    expect(isScannerPath(path)).toBe(true);
  }
  expect(isScannerPath("/activities/people")).toBe(false);
  expect(isScannerPath("/others/statistics")).toBe(false);
});
