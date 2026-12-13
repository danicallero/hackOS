import { describe, expect, it } from "vitest";
import { reviewFilterParams } from "./queue-reviews";

describe("reviewFilterParams", () => {
  it("leaves out empty and blank filters", () => {
    expect(reviewFilterParams({ roomId: "", q: "   ", status: undefined })).toEqual({});
  });

  it("sends every filter, the trimmed search and the ordered sort keys", () => {
    expect(
      reviewFilterParams({
        queueGroupId: "3",
        challengeId: "4",
        roomId: "5",
        judgeId: "6",
        status: "draft",
        q: " ana ",
        sort: [
          { id: "nota", dir: "desc" },
          { id: "project", dir: "asc" },
        ],
      }),
    ).toEqual({
      queueGroupId: "3",
      challengeId: "4",
      roomId: "5",
      judgeId: "6",
      status: "draft",
      q: "ana",
      sort: "nota:desc,project:asc",
    });
  });
});
