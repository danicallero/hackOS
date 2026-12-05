import { forgetSnapshot, rememberSnapshot, unchangedSnapshot } from "./scanner-snapshot-memo";
import type { ScannerSnapshot } from "./scanner-types";

const snapshot = { people: [] } as unknown as ScannerSnapshot;

describe("scanner snapshot memo (H22-H26)", () => {
  afterEach(() => forgetSnapshot());

  it("returns the same object only for an identical response of the same owner", () => {
    rememberSnapshot(1, '{"a":1}', snapshot);
    expect(unchangedSnapshot(1, '{"a":1}')).toBe(snapshot);
    expect(unchangedSnapshot(1, '{"a":2}')).toBeNull();
    expect(unchangedSnapshot(2, '{"a":1}')).toBeNull();
  });

  it("forgets after the roster cache is wiped so the next response is written again", () => {
    rememberSnapshot(1, "x", snapshot);
    forgetSnapshot(1);
    expect(unchangedSnapshot(1, "x")).toBeNull();
  });
});
