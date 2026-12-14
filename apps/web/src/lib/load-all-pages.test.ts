import { expect, it, vi } from "vitest";
import { loadAllPages, PAGE_SIZE } from "./load-all-pages";

it("reads every page in order and stops at the total", async () => {
  const rows = Array.from({ length: PAGE_SIZE * 2 + 5 }, (_, i) => i);
  const fetchPage = vi.fn(async ({ limit, offset }: { limit: number; offset: number }) => ({
    items: rows.slice(offset, offset + limit),
    total: rows.length,
  }));
  expect(await loadAllPages(fetchPage)).toEqual(rows);
  expect(fetchPage.mock.calls.map(([page]) => page.offset)).toEqual([0, PAGE_SIZE, PAGE_SIZE * 2]);
});

it("stops on an empty page even when the total is larger", async () => {
  const fetchPage = vi.fn(async () => ({ items: [], total: 10 }));
  expect(await loadAllPages(fetchPage)).toEqual([]);
  expect(fetchPage).toHaveBeenCalledTimes(1);
});
