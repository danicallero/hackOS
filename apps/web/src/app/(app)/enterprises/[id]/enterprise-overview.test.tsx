import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import type { Enterprise } from "../shared";
import { EnterpriseOverview } from "./enterprise-overview";

const get = vi.fn();
const results = new Map<string, { data: unknown; error: unknown }>();
let load: (() => Promise<unknown>)[] = [];

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { get: (path: string) => get(path) },
}));
vi.mock("@/hooks/use-live-query", () => ({
  useLiveQuery: (
    fetcher: () => Promise<unknown>,
    _topic: unknown,
    _events: unknown,
    options: { resourceKey: unknown[] },
  ) => {
    load.push(fetcher);
    const kind = String(options.resourceKey.includes("merch") ? "merch" : "challenges");
    return { ...(results.get(kind) ?? { data: null, error: null }), refetch: vi.fn() };
  },
}));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));

vi.mock("./enterprise-talks", () => ({ EnterpriseTalks: () => null }));

const enterprise = { id: 7, name: "Acme Example Labs" } as Enterprise;
const challenge = (values: Record<string, unknown> = {}) => ({
  id: 3,
  title: "Build for good",
  enterprise_name: enterprise.name,
  description: "",
  criteria: null,
  prizes: null,
  judging_panel_criteria: null,
  visibility: "hidden",
  available_from: null,
  ...values,
});

let root: Root;
let node: HTMLDivElement;
beforeEach(() => {
  results.clear();
  load = [];
  get.mockReset();
  node = document.createElement("div");
  document.body.append(node);
  root = createRoot(node);
});
afterEach(async () => {
  await act(async () => root.unmount());
  node.remove();
});

const render = (canManage = false) =>
  act(async () =>
    root.render(
      <EnterpriseOverview enterprise={enterprise} canManage={canManage} members={null} />,
    ),
  );
const links = () => [...node.querySelectorAll("a")].map((a) => a.getAttribute("href"));

describe("company summary (H73)", () => {
  it("opens a challenge and offers its next missing step", async () => {
    results.set("challenges", { data: [challenge()], error: null });
    results.set("merch", { data: [], error: null });
    await render();
    expect(links()).toEqual([
      "/challenges/3",
      "/challenges/3",
      "/sponsor-logistics?tab=challenges",
      "/sponsor-logistics?tab=merch",
    ]);
    expect(node.textContent).toContain("nextActionChallengeDescription");
    expect(node.textContent).toContain("challengeState_draft");
    expect(node.textContent).toContain("merchEmpty");
    expect(node.textContent).toContain("merchAdd");
  });

  it("shows the excerpt and prizes, and deep-links the judging step", async () => {
    results.set("challenges", {
      data: [
        challenge({
          description: "Ship something useful",
          criteria: "Impact",
          prizes: [{ name: "First prize" }, { name: "Second prize" }],
        }),
      ],
      error: null,
    });
    results.set("merch", {
      data: [{ id: 1, enterpriseId: 7, location: "stand", item: "Stickers" }],
      error: null,
    });
    await render();
    expect(node.textContent).toContain("Ship something useful");
    expect([...node.querySelectorAll("ul[aria-label] li")].map((li) => li.textContent)).toEqual([
      "First prize",
      "Second prize",
    ]);
    expect(links()).toContain("/challenges/3?tab=judging");
    expect(node.textContent).toContain("Stickers");
    expect(node.textContent).toContain("merchStand");
    expect(node.textContent).toContain("summaryManageMerch");
  });

  it("links a manager to the organisation's views, filtered by the company", async () => {
    results.set("challenges", { data: [], error: null });
    results.set("merch", { data: [], error: null });
    await render(true);
    expect(links()).toEqual([
      "/sponsor-logistics?tab=challenges&company=7",
      "/sponsor-logistics?tab=merch&company=7",
    ]);
  });

  it.each([
    [false, "/api/challenges/mine"],
    [true, "/api/challenges"],
  ])("reads challenges by permission (manager: %s)", async (canManage, path) => {
    get.mockResolvedValue({
      challenges: [challenge(), challenge({ id: 4, enterprise_name: "Other" })],
    });
    await render(canManage);
    await expect(load[0]?.()).resolves.toHaveLength(1);
    expect(get).toHaveBeenCalledWith(path);
  });

  it.each([
    [403, false],
    [503, true],
  ])("shows a %s failure, retrying only when it can help", async (status, retry) => {
    results.set("challenges", { data: null, error: new ApiError(status, "denied", "no access") });
    results.set("merch", { data: [], error: null });
    await render();
    expect(node.querySelector('[role="alert"]')).not.toBeNull();
    expect(node.textContent?.includes("retry")).toBe(retry);
  });
});
