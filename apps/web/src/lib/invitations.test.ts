import { beforeEach, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("@/lib/api", () => ({ api: { get: (...args: unknown[]) => get(...args) } }));

import {
  INVITATIONS_PAGE_SIZE,
  invitationsKey,
  lastPageOffset,
  listInvitations,
  sortParams,
} from "./invitations";

beforeEach(() => get.mockReset());

it("sorts newest first when no column is sorted", () => {
  expect(sortParams([])).toEqual({ sort: "created", dir: "desc" });
});

it("maps a sorted column to the server key and direction", () => {
  expect(sortParams([{ id: "recipient", dir: "asc" }])).toEqual({ sort: "recipient", dir: "asc" });
  expect(sortParams([{ id: "expires", dir: "desc" }])).toEqual({ sort: "expires", dir: "desc" });
});

it("ignores columns the server cannot sort by", () => {
  expect(sortParams([{ id: "uses", dir: "asc" }])).toEqual({ sort: "created", dir: "desc" });
});

it("requests one bounded page with the filters on the server", async () => {
  get.mockResolvedValue({ items: [], total: 0, counts: {} });
  const controller = new AbortController();
  await listInvitations(
    { status: "expired", q: "ana", sort: [{ id: "status", dir: "asc" }], offset: 50 },
    controller.signal,
  );
  expect(get).toHaveBeenCalledWith("/api/invites/directory", {
    signal: controller.signal,
    query: {
      status: "expired",
      q: "ana",
      sort: "status",
      dir: "asc",
      limit: INVITATIONS_PAGE_SIZE,
      offset: 50,
    },
  });
});

it("omits an empty search", async () => {
  get.mockResolvedValue({ items: [], total: 0, counts: {} });
  await listInvitations({ status: "all", q: "", sort: [], offset: 0 });
  expect(get.mock.calls[0]?.[1].query.q).toBeUndefined();
});

it("keys every request dimension so each view caches separately", () => {
  const base = { status: "all", q: "", sort: [], offset: 0 } as const;
  const keys = [
    invitationsKey(base),
    invitationsKey({ ...base, status: "used" }),
    invitationsKey({ ...base, q: "x" }),
    invitationsKey({ ...base, sort: [{ id: "created", dir: "asc" }] }),
    invitationsKey({ ...base, offset: 25 }),
  ].map((key) => JSON.stringify(key));
  expect(new Set(keys).size).toBe(keys.length);
});

it("finds the last page offset", () => {
  expect(lastPageOffset(0, 25)).toBe(0);
  expect(lastPageOffset(25, 25)).toBe(0);
  expect(lastPageOffset(26, 25)).toBe(25);
  expect(lastPageOffset(75, 25)).toBe(50);
});
