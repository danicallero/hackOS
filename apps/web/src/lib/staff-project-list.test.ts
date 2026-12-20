import { describe, expect, it } from "vitest";
import { sortQuery, staffProjectKey, staffProjectQuery } from "./staff-project-list";

describe("staff project list query", () => {
  it("maps the first sort key and ignores the rest", () => {
    expect(
      sortQuery([
        { id: "commits", dir: "desc" },
        { id: "name", dir: "asc" },
      ]),
    ).toEqual({ sort: "commits", dir: "desc" });
    expect(sortQuery([])).toEqual({});
    expect(sortQuery([{ id: "unknown", dir: "asc" }])).toEqual({});
  });

  it("builds a page request from the screen state", () => {
    expect(
      staffProjectQuery({
        search: " robot ",
        submission: "draft",
        challengeId: "7",
        sort: [{ id: "name", dir: "asc" }],
        offset: 50,
      }),
    ).toEqual({
      q: "robot",
      submission: "draft",
      challengeId: 7,
      sort: "name",
      dir: "asc",
      limit: 50,
      offset: 50,
    });
    const empty = staffProjectQuery({
      search: "",
      submission: "all",
      challengeId: "",
      sort: [],
      offset: 0,
    });
    expect(empty.q).toBeUndefined();
    expect(empty.submission).toBeUndefined();
    expect(empty.challengeId).toBeUndefined();
  });

  it("gives each page and filter its own cache key", () => {
    const a = staffProjectQuery({
      search: "",
      submission: "",
      challengeId: "",
      sort: [],
      offset: 0,
    });
    expect(staffProjectKey(a)).not.toEqual(staffProjectKey({ ...a, offset: 50 }));
    expect(staffProjectKey(a)).not.toEqual(staffProjectKey({ ...a, submission: "draft" }));
  });

  it("passes a valid evaluation filter and sort and drops an unknown one", () => {
    const base = { search: "", submission: "", challengeId: "", sort: [], offset: 0 };
    expect(
      staffProjectQuery({
        ...base,
        evaluation: "in_progress",
        sort: [{ id: "score", dir: "desc" }],
      }),
    ).toMatchObject({ evaluation: "in_progress", sort: "score", dir: "desc" });
    expect(staffProjectQuery({ ...base, evaluation: "bogus" }).evaluation).toBeUndefined();
  });
});
