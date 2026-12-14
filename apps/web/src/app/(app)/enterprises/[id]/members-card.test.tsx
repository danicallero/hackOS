import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { MembersCard } from "./members-card";

let fetcher: () => Promise<unknown>;
let people: unknown;
vi.mock("@/hooks/use-live-query", () => ({
  useLiveQuery: (load: () => Promise<unknown>) => {
    fetcher = load;
    return { data: people, error: null, refetch: vi.fn() };
  },
}));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));
vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const ana = { userId: 1, name: "Ana", email: "ana@example.com" };
const bo = { userId: 2, name: "Bo", email: "bo@example.com" };
let root: Root;
let node: HTMLDivElement;
beforeEach(() => {
  vi.mocked(api.get).mockImplementation((async (path: string) =>
    path.endsWith("/members") ? { members: [ana] } : { judges: [ana, bo] }) as typeof api.get);
  vi.mocked(api.delete).mockReset();
  node = document.createElement("div");
  document.body.append(node);
  root = createRoot(node);
});
afterEach(() => {
  act(() => root.unmount());
  node.remove();
});

const render = (canManage: boolean) =>
  act(async () => root.render(<MembersCard enterpriseId={7} canManage={canManage} />));
const removeButtons = () =>
  [...node.querySelectorAll("li button")] as unknown as HTMLButtonElement[];

describe("company members (H43, H46)", () => {
  it("lists members and outside judges once each and removes every link", async () => {
    people = [
      { ...ana, member: true, roster: true },
      { ...bo, member: false, roster: true },
    ];
    await render(true);
    expect(node.querySelectorAll("li")).toHaveLength(2);
    await act(async () => userEvent.setup().click(removeButtons()[0]!));
    expect(vi.mocked(api.delete).mock.calls.map(([path]) => path)).toEqual([
      "/api/enterprises/7/members/1",
      "/api/enterprises/7/judges/1",
    ]);
  });

  it("shows a representative every member but no way to remove one", async () => {
    people = null;
    await render(false);
    await expect(fetcher()).resolves.toEqual([
      { ...ana, member: true, roster: true },
      { ...bo, member: false, roster: true },
    ]);
    people = [
      { ...ana, member: true, roster: false },
      { ...bo, member: false, roster: true },
    ];
    await render(false);
    expect(node.querySelectorAll("li")).toHaveLength(2);
    expect(removeButtons()).toHaveLength(1);
    await act(async () => userEvent.setup().click(removeButtons()[0]!));
    expect(vi.mocked(api.delete).mock.calls.map(([path]) => path)).toEqual([
      "/api/enterprises/7/judges/2",
    ]);
  });
});
