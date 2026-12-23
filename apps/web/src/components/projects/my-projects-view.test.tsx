import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { resetServerStateForTests, setServerStateIdentity } from "@/lib/server-state";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const nav = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
const env = vi.hoisted(() => ({ isPureApplicant: false }));

vi.mock("next/navigation", () => {
  const router = { replace: nav.replace, push: nav.push, prefetch: vi.fn() };
  return { useRouter: () => router, usePathname: () => "/my-project" };
});
vi.mock("@/lib/api", () => ({
  api: { get: vi.fn(), post: vi.fn() },
  ApiError: class ApiError extends Error {},
}));
vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({ isPureApplicant: env.isPureApplicant }),
}));
vi.mock("@/lib/i18n", () => {
  const value = { t: (key: string) => key, language: "en" };
  return { useLocale: () => value };
});
vi.mock("@/components/common/section-navigation", () => ({ ProjectsSectionHeader: () => null }));

const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const calls = (path: string) => get.mock.calls.filter(([requested]) => requested === path).length;

const project = (id: number, name: string) => ({
  id,
  name,
  members: [],
  challenges: [],
  template: [],
  responses: {},
});
let projects: ReturnType<typeof project>[];
let canCreate: boolean;
let publicEvent: object;
let invites: { id: number; projectId: number; name: string; invitedBy: string | null }[];
let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  resetServerStateForTests();
  setServerStateIdentity(1);
  nav.replace.mockReset();
  env.isPureApplicant = false;
  projects = [project(1, "Rover"), project(2, "Drone")];
  invites = [];
  canCreate = true;
  publicEvent = {};
  get.mockReset();
  post.mockReset();
  get.mockImplementation((async (path: string) => {
    if (path === "/api/me/projects") return { projects, canCreate };
    if (path === "/api/public/event") return publicEvent;
    if (path === "/api/me/projects/invites") return { invites };
    return {};
  }) as typeof api.get);
  post.mockResolvedValue({} as never);
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function mount() {
  const { MyProjectsView } = await import("./my-projects-view");
  await act(async () => root.render(<MyProjectsView />));
}

describe("My projects reads through the shared cache (#1495)", () => {
  it("reads the list and the invitations once, and a remount reuses them", async () => {
    await mount();
    expect(container.textContent).toContain("Rover");
    act(() => root.unmount());
    root = createRoot(container);
    await mount();
    expect(container.textContent).toContain("Drone");
    expect(calls("/api/me/projects")).toBe(1);
    expect(calls("/api/me/projects/invites")).toBe(1);
  });

  it("answering an invitation drops the cached list so it is read again", async () => {
    invites = [{ id: 9, projectId: 3, name: "Rocket", invitedBy: "Ana" }];
    await mount();
    const accept = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "toastAcceptInvite: Rocket",
    ) as HTMLButtonElement;
    invites = [];
    projects = [...projects, project(3, "Rocket")];
    await act(async () => accept.click());
    expect(post).toHaveBeenCalledWith("/api/me/projects/3/invites/accept", {});
    expect(calls("/api/me/projects")).toBe(2);
    expect(container.textContent).toContain("Rocket");
  });

  it("any project mutation drops the cached list so the next mount reads it again", async () => {
    await mount();
    const { invalidateProjectReads } = await import("@/lib/native-projects");
    invalidateProjectReads(1);
    act(() => root.unmount());
    root = createRoot(container);
    await mount();
    expect(calls("/api/me/projects")).toBe(2);
    expect(calls("/api/me/projects/invites")).toBe(2);
  });

  it("a single project redirects once, straight from the cached read on remount", async () => {
    projects = [project(5, "Solo")];
    await mount();
    expect(nav.replace).toHaveBeenCalledWith("/my-project/5");
    nav.replace.mockClear();
    act(() => root.unmount());
    root = createRoot(container);
    await mount();
    expect(nav.replace).toHaveBeenCalledWith("/my-project/5");
    expect(calls("/api/me/projects")).toBe(1);
  });

  it("sends a pure applicant to the gallery without reading projects", async () => {
    env.isPureApplicant = true;
    await mount();
    expect(nav.replace).toHaveBeenCalledWith("/gallery");
    expect(calls("/api/me/projects")).toBe(0);
  });
});

describe("the empty list (H19, H20)", () => {
  const from = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

  it("states the empty fact alone, without asking for dates it does not need", async () => {
    projects = [];
    await mount();
    expect(container.textContent).toContain("myProjectsEmptyTitle");
    expect(container.textContent).not.toContain("projectCreation");
    expect(calls("/api/public/event")).toBe(0);
  });

  it.each([
    ["projectCreationOpensOn", 1, 2],
    ["projectCreationClosed", -2, -1],
    ["projectCreationUnavailable", -1, 1],
  ])("says %s when creating is not offered", async (message, start, end) => {
    projects = [];
    canCreate = false;
    publicEvent = { hackingStartsAt: from(start), hackingEndsAt: from(end) };
    await mount();
    expect(container.textContent).toContain(message);
  });
});
