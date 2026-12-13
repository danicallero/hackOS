import { describe, expect, it } from "vitest";
import {
  hasActiveResponseFilters,
  mergePageSelection,
  orderSelection,
  type ResponseQuery,
  responseQueryString,
} from "./response-query";

const base: ResponseQuery = {
  statuses: ["review"],
  wave: null,
  search: "",
  myReview: [],
  dietary: [],
  answers: {},
  sort: null,
};

describe("responseQueryString", () => {
  it("sends only what is set", () => {
    expect(responseQueryString(base)).toBe("statuses=review");
  });

  it("encodes every filter, the sort and review-note search", () => {
    const params = new URLSearchParams(
      responseQueryString(
        {
          ...base,
          statuses: ["accepted_internal", "rejected_internal"],
          wave: 2,
          search: " ana ",
          myReview: ["pending"],
          dietary: ["yes"],
          answers: { university: ["UDC"], empty: [] },
          sort: { id: "score", dir: "desc" },
          score: { op: "gt", value: 3.5 },
        },
        { limit: 50, offset: 100 },
      ),
    );
    expect(Object.fromEntries(params)).toEqual({
      statuses: "accepted_internal,rejected_internal",
      wave: "2",
      search: "ana",
      include_review_notes: "true",
      my_review: "pending",
      dietary: "yes",
      answers: '{"university":["UDC"]}',
      score_op: "gt",
      score: "3.5",
      sort: "avg_score",
      dir: "desc",
      limit: "50",
      offset: "100",
    });
  });

  it("maps every sortable column and ignores unknown ones", () => {
    const sort = (id: string) =>
      new URLSearchParams(responseQueryString({ ...base, sort: { id, dir: "asc" } })).get("sort");
    expect(sort("applicant")).toBe("name");
    expect(sort("submitted")).toBe("submitted_at");
    expect(sort("deadline")).toBe("confirmation_expires_at");
    expect(sort("nope")).toBeNull();
  });
});

describe("selection across pages", () => {
  it("keeps other pages' ids when this page's checkboxes change", () => {
    const current = new Set(["1", "2", "9"]);
    expect([...mergePageSelection(current, ["1", "2", "3"], new Set(["1", "3"]))].sort()).toEqual([
      "1",
      "3",
      "9",
    ]);
  });

  it("header select and clear touch only the page", () => {
    const current = new Set(["9"]);
    const all = mergePageSelection(current, ["1", "2"], new Set(["1", "2"]));
    expect([...all].sort()).toEqual(["1", "2", "9"]);
    expect([...mergePageSelection(all, ["1", "2"], new Set())]).toEqual(["9"]);
  });

  it("orders a selection by the table order", () => {
    expect(orderSelection([5, 3, 8, 1], [8, 5, 3])).toEqual([8, 5, 3, 1]);
  });
});

describe("hasActiveResponseFilters", () => {
  it("is false for blank filters and true for any selection", () => {
    expect(hasActiveResponseFilters(base, [])).toBe(false);
    expect(hasActiveResponseFilters({ ...base, search: " " }, [])).toBe(false);
    expect(hasActiveResponseFilters(base, ["review"])).toBe(true);
    expect(hasActiveResponseFilters({ ...base, answers: { a: ["x"] } }, [])).toBe(true);
  });
});
