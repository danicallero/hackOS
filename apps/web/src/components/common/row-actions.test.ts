import { describe, expect, it } from "vitest";
import { MAX_ROW_ACTION_SLOTS, rowActionSlots } from "./row-actions";

// The table sizes its actions column from this, so it must never exceed the cap.
describe("rowActionSlots", () => {
  it("shows every action up to the cap, then folds the rest into one menu slot", () => {
    expect([0, 1, 2, 3, 4, 9].map(rowActionSlots)).toEqual([
      0,
      1,
      2,
      3,
      MAX_ROW_ACTION_SLOTS,
      MAX_ROW_ACTION_SLOTS,
    ]);
  });
});
