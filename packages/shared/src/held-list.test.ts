import { describe, expect, it } from "vitest";
import { HeldList } from "./held-list";

type Row = { id: number; read?: boolean };
const rows = (...ids: number[]): Row[] => ids.map((id) => ({ id }));
const ids = (list: readonly Row[]) => list.map((row) => row.id);
const make = () => new HeldList<Row>((row) => String(row.id));

describe("HeldList (H50, H55)", () => {
  it("keeps an item being read in place after the filter stops matching it", () => {
    const list = make();
    list.view(rows(1, 2, 3), { scope: "unread", reading: "2" });
    expect(ids(list.view(rows(1, 3), { scope: "unread", reading: "2" }))).toEqual([1, 2, 3]);
    // Moving on to another item does not release the one read before.
    expect(ids(list.view(rows(1, 3), { scope: "unread", reading: "3" }))).toEqual([1, 2, 3]);
  });

  it("shows the version an action left, even while the list still holds the old one", () => {
    const list = make();
    const page = rows(1, 2);
    list.view(page, { scope: "unread" });
    list.hold({ id: 1, read: true });
    list.view(page, { scope: "unread" });
    expect(list.view(rows(2), { scope: "unread" })[0]).toEqual({ id: 1, read: true });
  });

  it("releases everything when the filter changes", () => {
    const list = make();
    list.view(rows(1, 2), { scope: "open", reading: "1" });
    expect(ids(list.view(rows(2), { scope: "closed", reading: "1" }))).toEqual([2]);
  });

  it("removes a deleted item, even the one being read", () => {
    const list = make();
    list.view(rows(1, 2), { scope: "all", reading: "1" });
    list.release("1");
    expect(ids(list.view(rows(2), { scope: "all", reading: "1" }))).toEqual([2]);
  });

  it("drops what it was not asked to keep on a server-filtered list", () => {
    const list = make();
    list.view(rows(1, 2), { scope: "all" });
    expect(ids(list.view(rows(2), { scope: "all" }))).toEqual([2]);
  });

  it("keeps rows of a client filter while they are still in the source", () => {
    const list = make();
    const all = rows(1, 2, 3);
    list.view(all, { scope: "starred", source: all });
    const edited = [all[0] as Row, { id: 2, read: true }, all[2] as Row];
    const kept = list.view([edited[0] as Row, edited[2] as Row], {
      scope: "starred",
      source: edited,
    });
    expect(kept).toEqual([{ id: 1 }, { id: 2, read: true }, { id: 3 }]);
    expect(ids(list.view(rows(1, 3), { scope: "starred", source: rows(1, 3) }))).toEqual([1, 3]);
  });

  it("keeps the place of the first item, below newer arrivals", () => {
    const list = make();
    list.view(rows(2, 3), { scope: "unread", reading: "2" });
    expect(ids(list.view(rows(4, 3), { scope: "unread" }))).toEqual([4, 2, 3]);
  });

  it("returns the same array while nothing changes", () => {
    const list = make();
    const page = rows(1);
    expect(list.view(page, { scope: "all" })).toBe(list.view(page, { scope: "all" }));
  });
});
