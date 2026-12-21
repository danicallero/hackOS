import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { MembersCard } from "./members-card";

let people: unknown;
vi.mock("@/hooks/use-live-query", () => ({
  useLiveQuery: () => {
    return { data: people, error: null, refetch: vi.fn() };
  },
}));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, values?: object) => (values ? `${key} ${JSON.stringify(values)}` : key),
    language: "en",
  }),
}));
vi.mock("@/lib/toast", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const ana = { userId: 1, name: "Ana", surname: null, email: "ana@example.com", external: false };
const bo = { userId: 2, name: "Bo", surname: null, email: "bo@example.com", external: true };
let root: Root;
let node: HTMLDivElement;
beforeEach(() => {
  people = [ana, bo];
  vi.mocked(api.delete).mockReset();
  node = document.createElement("div");
  document.body.append(node);
  root = createRoot(node);
});
afterEach(() => {
  act(() => root.unmount());
  node.remove();
});

const render = (canManage: boolean, representativeLimit: number | null = null) =>
  act(async () =>
    root.render(
      <MembersCard
        enterpriseId={7}
        canManage={canManage}
        representativeLimit={representativeLimit}
      />,
    ),
  );
const removeButtons = () =>
  [...node.querySelectorAll("li button")] as unknown as HTMLButtonElement[];
const removed = () => vi.mocked(api.delete).mock.calls.map(([path]) => path);
const click = (button: HTMLButtonElement) => act(async () => userEvent.setup().click(button));

describe("company members (H43, H46)", () => {
  it("removes each link where it lives", async () => {
    await render(true);
    await click(removeButtons()[0]!);
    await click(removeButtons()[1]!);
    expect(removed()).toEqual(["/api/enterprises/7/members/1", "/api/enterprises/7/judges/2"]);
  });

  it("lets a representative remove outside people only, and add nobody", async () => {
    await render(false);
    expect(node.querySelectorAll("li")).toHaveLength(2);
    expect(removeButtons()).toHaveLength(1);
    expect(node.textContent).not.toContain("addMemberLabel");
    await click(removeButtons()[0]!);
    expect(removed()).toEqual(["/api/enterprises/7/judges/2"]);
  });

  it("counts representatives against the limit, leaving outside people out", async () => {
    await render(true, 3);
    expect(node.textContent).toContain('representativeCount {"count":1,"limit":3}');
  });

  it("shows no count when the company is unlimited", async () => {
    await render(true);
    expect(node.textContent).not.toContain("representativeCount");
  });

  it("discloses a representative's invite links inline under the heading", async () => {
    vi.mocked(api.get).mockResolvedValue([]);
    await render(false);
    const toggle = [...node.querySelectorAll("button")].find(
      (b) => b.textContent === "inviteLink",
    )!;
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(node.textContent).not.toContain("createLink");
    await click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const region = document.getElementById(toggle.getAttribute("aria-controls")!);
    expect(node.contains(region)).toBe(true);
    expect(region?.textContent).toContain("createLink");
    expect(document.querySelector("[role=dialog]")).toBeNull();
    await click(toggle);
    expect(node.textContent).not.toContain("createLink");
  });

  it("stops a representative creating links at the limit", async () => {
    await render(false, 1);
    await click([...node.querySelectorAll("button")].find((b) => b.textContent === "inviteLink")!);
    const create = [...document.querySelectorAll("button")].find(
      (b) => b.textContent === "createLink",
    );
    expect(create?.disabled).toBe(true);
    expect(document.body.textContent).toContain("representativeLimitReached");
  });
});
