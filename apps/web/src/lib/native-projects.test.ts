import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ api: { get: vi.fn() } }));

import { api } from "@/lib/api";
import { loadStaffProjects } from "./native-projects";

const project = (id: number) => ({ id, name: `P${id}` });

describe("loadStaffProjects", () => {
  beforeEach(() => vi.mocked(api.get).mockReset());

  it("reads the whole list in bounded pages", async () => {
    vi.mocked(api.get)
      .mockResolvedValueOnce({
        repos: Array.from({ length: 200 }, (_, i) => project(i)),
        total: 201,
      })
      .mockResolvedValueOnce({ repos: [project(200)], total: 201 });
    const { repos } = await loadStaffProjects();
    expect(repos).toHaveLength(201);
    expect(api.get).toHaveBeenNthCalledWith(
      2,
      "/api/repos",
      expect.objectContaining({ query: { limit: 200, offset: 200 } }),
    );
  });

  it("accepts an API that ignores limit", async () => {
    vi.mocked(api.get).mockResolvedValueOnce({ repos: [project(1), project(2)] });
    expect((await loadStaffProjects()).repos).toHaveLength(2);
    expect(api.get).toHaveBeenCalledOnce();
  });
});
