import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ api: { get: vi.fn() } }));

import { api } from "@/lib/api";
import { loadProjectActivity, loadStaffProjectPage } from "./native-projects";

describe("loadStaffProjectPage", () => {
  beforeEach(() => vi.mocked(api.get).mockReset());

  it("sends filters, sort and one page to the server", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      repos: [],
      total: 0,
      counts: { draft: 0, submitted: 0 },
    });
    await loadStaffProjectPage({
      q: "robot",
      submission: "draft",
      challengeId: 3,
      memberIds: [1, 2],
      sort: "commits",
      dir: "desc",
      limit: 50,
      offset: 100,
    });
    expect(api.get).toHaveBeenCalledWith("/api/repos", {
      signal: undefined,
      query: {
        q: "robot",
        submission: "draft",
        challengeId: 3,
        memberIds: "1,2",
        sort: "commits",
        dir: "desc",
        limit: 50,
        offset: 100,
      },
    });
  });

  it("omits an empty member list", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({});
    await loadStaffProjectPage({ memberIds: [], limit: 10, offset: 0 });
    expect(vi.mocked(api.get).mock.calls[0]?.[1]?.query?.memberIds).toBeUndefined();
  });
});

describe("loadProjectActivity", () => {
  beforeEach(() => vi.mocked(api.get).mockReset());

  it("asks only for the projects on screen and keys them by id", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({
      teams: [{ repoId: 4, commits: 2, pullRequests: 1 }],
    });
    const map = await loadProjectActivity([4, 5]);
    expect(api.get).toHaveBeenCalledWith("/api/projects/github-activity", {
      signal: undefined,
      query: { repoIds: "4,5", limit: 2 },
    });
    expect(map.get(4)?.commits).toBe(2);
    expect(map.has(5)).toBe(false);
  });

  it("skips the request for an empty page", async () => {
    expect((await loadProjectActivity([])).size).toBe(0);
    expect(api.get).not.toHaveBeenCalled();
  });
});
