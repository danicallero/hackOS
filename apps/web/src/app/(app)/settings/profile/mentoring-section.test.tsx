import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MentoringSection } from "./mentoring-section";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const env = vi.hoisted(() => ({ published: false, search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: env.replace }),
  useSearchParams: () => new URLSearchParams(env.search),
}));
vi.mock("@/hooks/use-own-helper-profile", () => ({
  useOwnHelperProfile: () => ({ data: { eligible: false, published: env.published } }),
}));
vi.mock("@/components/profile/mentor-profile-editor", () => ({
  MentorProfileEditor: () => null,
}));
vi.mock("@/components/help-desk/availability-editor", () => ({ AvailabilityEditor: () => null }));

let root: Root;
let container: HTMLDivElement;
beforeEach(() => {
  Object.assign(env, { published: false, search: "next=%2Fhelp-desk%3Ftab%3Dhelp" });
  vi.clearAllMocks();
  container = document.createElement("div");
  root = createRoot(container);
});
afterEach(() => act(() => root.unmount()));
const render = () => act(async () => root.render(<MentoringSection />));

describe("publishing from the help desk (H61, H66)", () => {
  it("returns once the profile is published", async () => {
    await render();
    expect(env.replace).not.toHaveBeenCalled();
    env.published = true;
    await render();
    expect(env.replace).toHaveBeenCalledExactlyOnceWith("/help-desk?tab=help");
  });
  it("stays when the profile was already published or there is nowhere to return", async () => {
    env.published = true;
    await render();
    expect(env.replace).not.toHaveBeenCalled();
    env.published = false;
    env.search = "";
    await render();
    env.published = true;
    await render();
    expect(env.replace).not.toHaveBeenCalled();
  });
  it("never leaves the app", async () => {
    env.search = "next=%2F%2Fevil.example";
    await render();
    env.published = true;
    await render();
    expect(env.replace).toHaveBeenCalledWith("/event");
  });
});
