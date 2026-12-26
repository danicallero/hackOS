const mockMutation = jest.fn();
const mockApiFetch = jest.fn();
const mockOpen = jest.fn();
jest.mock("@/lib/api-mutation", () => ({
  apiMutation: (...args: unknown[]) => mockMutation(...args),
}));
jest.mock("@/lib/api", () => ({ apiFetch: (...args: unknown[]) => mockApiFetch(...args) }));
jest.mock("expo-web-browser", () => ({
  openAuthSessionAsync: (...args: unknown[]) => mockOpen(...args),
}));

import { authorizeGithubForProject, linkGithubAccount } from "./github";

const COMPLETE = "/api/me/github/complete";
const returned = (query: string) => ({
  type: "success",
  url: `hackos://github-callback?${query}`,
});

beforeEach(() => {
  for (const mock of [mockMutation, mockApiFetch, mockOpen]) mock.mockReset();
  mockMutation.mockResolvedValueOnce({ url: "https://github.test/start" });
  mockApiFetch.mockResolvedValueOnce({ url: "https://github.test/start" });
});

describe("linking a repository (H18)", () => {
  it("finishes with the code GitHub returned", async () => {
    mockOpen.mockResolvedValueOnce(returned("code=c1&state=s1"));
    mockMutation.mockResolvedValueOnce({ kind: "select", repoId: 5 });

    await expect(authorizeGithubForProject(5, true)).resolves.toBe(true);

    expect(mockMutation.mock.calls).toEqual([
      ["/api/me/projects/5/github/install", { authorize: true, app: true }],
      [COMPLETE, { code: "c1", state: "s1" }],
    ]);
    expect(mockOpen).toHaveBeenCalledWith("https://github.test/start", "hackos://github-callback");
  });

  it("goes back to GitHub when the App had to be installed first", async () => {
    mockOpen
      .mockResolvedValueOnce(returned("code=c1&state=s1&installation_id=77"))
      .mockResolvedValueOnce(returned("code=c2&state=s2"));
    mockMutation
      .mockResolvedValueOnce({ kind: "install", url: "https://github.test/authorize" })
      .mockResolvedValueOnce({ kind: "select", repoId: 5 });

    await expect(authorizeGithubForProject(5, false)).resolves.toBe(true);

    expect(mockOpen.mock.calls.map(([url]) => url)).toEqual([
      "https://github.test/start",
      "https://github.test/authorize",
    ]);
    expect(mockMutation.mock.calls.slice(1)).toEqual([
      [COMPLETE, { code: "c1", state: "s1", installationId: 77 }],
      [COMPLETE, { code: "c2", state: "s2" }],
    ]);
  });

  it("gives up when GitHub keeps asking to install", async () => {
    mockOpen.mockResolvedValue(returned("code=c&state=s"));
    mockMutation.mockResolvedValue({ kind: "install", url: "https://github.test/again" });
    await expect(authorizeGithubForProject(5, true)).resolves.toBe(false);
    expect(mockOpen).toHaveBeenCalledTimes(3);
  });
});

it("links the account of the profile (#934)", async () => {
  mockOpen.mockResolvedValueOnce(returned("code=c1&state=s1"));
  await expect(linkGithubAccount(true)).resolves.toBe(true);
  expect(mockApiFetch.mock.calls.map(([path, init]) => [path, JSON.parse(init.body)])).toEqual([
    ["/api/me/github/authorize", { app: true, selectAccount: true }],
    [COMPLETE, { code: "c1", state: "s1" }],
  ]);
});

describe.each([
  ["repository", () => authorizeGithubForProject(5, true)],
  ["account", () => linkGithubAccount(false)],
])("a %s link that does not finish (H18, #934)", (_name, link) => {
  it.each([
    ["the browser was closed", { type: "cancel" }],
    ["GitHub returned no code", returned("error=access_denied&state=s1")],
    ["GitHub returned no state", returned("code=c1")],
  ])("links nothing when %s", async (_reason, result) => {
    mockOpen.mockResolvedValueOnce(result);
    await expect(link()).resolves.toBe(false);
    const paths = [...mockMutation.mock.calls, ...mockApiFetch.mock.calls].map(([path]) => path);
    expect(paths).toHaveLength(1);
    expect(paths).not.toContain(COMPLETE);
  });
});
