import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import type { Enterprise } from "@/lib/enterprises";
import { EnterpriseOverview } from "./enterprise-overview";

const get = vi.fn();
const post = vi.fn();
const results = new Map<string, { data: unknown; error: unknown }>();
let load: (() => Promise<unknown>)[] = [];

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { get: (path: string) => get(path), post: (...sent: unknown[]) => post(...sent) },
}));
vi.mock("@/hooks/use-live-query", () => ({
  useLiveQuery: (
    fetcher: () => Promise<unknown>,
    _topic: unknown,
    _events: unknown,
    options: { resourceKey: unknown[] },
  ) => {
    const key = options.resourceKey;
    if (key.length === 2 && key[0] === "enterprise")
      return { data: company.data, error: null, refetch: vi.fn() };
    const kind = ["merch", "talks", "deadlines", "members", "sponsor-faq", "posts"].find((k) =>
      key.includes(k),
    );
    if (!kind) load.push(fetcher);
    return {
      ...(results.get(kind ?? "challenges") ?? { data: null, error: null }),
      refetch: vi.fn(),
    };
  },
}));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
  languageName: (language: string) => language,
}));

const session = vi.hoisted(() => ({ canOffer: false }));
vi.mock("@/lib/session", () => ({ useCan: () => session.canOffer }));
const company = vi.hoisted(() => ({ data: null as unknown }));
const helper = vi.hoisted(() => ({ data: null as unknown }));
vi.mock("@/hooks/use-own-helper-profile", () => ({ useHelperProfileOf: () => helper }));
const journey = vi.hoisted(() => ({ status: "pending" }));
vi.mock("@/hooks/use-server-resource", () => ({
  useServerResource: () => ({
    data: { steps: [{ step: "mentor_profile", status: journey.status }] },
  }),
}));
const replace = vi.hoisted(() => vi.fn());
const search = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace }),
  useSearchParams: () => new URLSearchParams(search.value),
}));

const enterprise = {
  id: 7,
  name: "Acme Example Labs",
  description: "About",
  website: "https://example.com",
} as Enterprise;
const challenge = (values: Record<string, unknown> = {}) => ({
  id: 3,
  title: "Build for good",
  enterprise_id: enterprise.id,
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
  results.set("talks", { data: [], error: null });
  results.set("posts", { data: { items: [], canDecide: true }, error: null });
  search.value = "";
  session.canOffer = false;
  journey.status = "pending";
  helper.data = null;
  company.data = enterprise;
  results.set("deadlines", {
    data: { challenges: "2027-02-01", merch: null, schedule: null },
    error: null,
  });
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

describe("what the company prepares (H73)", () => {
  const rowTexts = () =>
    [...node.querySelectorAll("li")].map((li) => li.textContent?.replace(/\s+/g, " ").trim());

  it("groups pending actions with their deadline and destination", async () => {
    results.set("challenges", { data: [challenge()], error: null });
    results.set("merch", { data: [], error: null });
    await render();
    expect([...node.querySelectorAll("h2")].map((h) => h.textContent)).toEqual(["pendingTitle"]);
    expect(links()).toEqual(["/challenges/3", "/sponsor-logistics?tab=merch"]);
    expect(rowTexts()[0]).toContain("nextActionChallengeDescription");
    expect(rowTexts()[0]).toContain("dueDateLabel");
    expect(rowTexts()[1]).toContain("companyMerchAdd");
  });

  it("omits completed actions and never asks a representative to publish (H45)", async () => {
    results.set("challenges", {
      data: [
        challenge({
          description: "Ship",
          criteria: "Impact",
          prizes: [{ name: "Drone" }],
          judging_panel_criteria: [{ key: "q" }],
        }),
      ],
      error: null,
    });
    results.set("merch", {
      data: [{ id: 1, enterpriseId: 7, location: "stand", item: "Stickers" }],
      error: null,
    });
    await render();
    expect(node.textContent).not.toContain("nextActionChallengePublish");
    expect(node.textContent).toContain("onboardingNothingToDo");
    expect(node.textContent).not.toContain("pendingMerchItems");
  });

  it("asks for the description attendees read, and opens it (H44)", async () => {
    company.data = { ...enterprise, description: null };
    results.set("challenges", { data: [], error: null });
    results.set("merch", { data: [], error: null });
    await render();
    expect(node.textContent).toContain("companyDescriptionStep");
    expect(links()).toContain("/sponsor-logistics?tab=company&company=7&edit=description");
  });

  describe("a post about the company (#2207)", () => {
    const review = {
      ...{ deliveryId: 5, revision: 3, plannedOn: null, status: "pending", comment: null },
      ...{ requestedAt: "2027-01-01T10:00:00Z", decidedAt: null, decidedBy: null },
      post: {
        channel: { id: "li", network: "linkedin", name: "Example" },
        ...{ placement: "feed", language: "en", text: "Acme joins us" },
      },
      files: [
        { id: 8, kind: "image", width: 10, height: 10, fileName: "acme.png", altText: "Logo" },
      ],
    };
    const open = async (changes: object = {}, canDecide = true) => {
      results.set("challenges", { data: [], error: null });
      results.set("merch", { data: [], error: null });
      const items = [{ ...review, ...changes }];
      results.set("posts", { data: { items, canDecide }, error: null });
      search.value = "post=5";
      await render();
    };
    const button = (name: string) =>
      [...document.body.querySelectorAll("button")].find(({ textContent }) => textContent === name);
    const press = (name: string) => act(async () => button(name)?.click());

    beforeEach(() => post.mockReset().mockResolvedValue(review));

    it("is pending until a representative approves what is on screen", async () => {
      await open();
      expect(rowTexts()[0]).toContain("companyPostWaiting");
      expect(links()).toContain("/sponsor-logistics?tab=company&company=7&post=5");
      expect(document.body.textContent).toContain("Acme joins us");
      expect(document.body.querySelector("img")?.src).toContain(
        "/api/enterprises/7/post-reviews/5/files/8",
      );
      await press("companyPostApprove");
      expect(post).toHaveBeenCalledWith("/api/enterprises/7/post-reviews/5/decision", {
        ...{ revision: 3, decision: "approved" },
      });
      expect(replace).toHaveBeenCalledWith("/sponsor-logistics?tab=company&company=7", {
        scroll: false,
      });
    });

    it("needs to hear what to change", async () => {
      await open();
      await press("companyPostAskChanges");
      expect(button("send")?.disabled).toBe(true);
      const field = document.body.querySelector("textarea") as HTMLTextAreaElement;
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(
          field,
          " Use the new logo ",
        );
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await press("send");
      expect(post).toHaveBeenCalledWith("/api/enterprises/7/post-reviews/5/decision", {
        ...{ revision: 3, decision: "changes_requested", comment: "Use the new logo" },
      });
    });

    it("is only read once answered, or by whoever does not represent the company", async () => {
      await open({ status: "approved" });
      expect(node.textContent).toContain("companyReviewApproved");
      expect(button("companyPostApprove")).toBeUndefined();
      await open({}, false);
      expect(node.textContent).toContain("companyReviewPending");
      expect(node.textContent).not.toContain("companyPostWaiting");
      expect(button("companyPostApprove")).toBeUndefined();
    });
  });

  it("shows the talks once there is one", async () => {
    results.set("challenges", { data: [], error: null });
    results.set("merch", { data: [], error: null });
    results.set("talks", {
      data: [{ talks: [{ slot: null, activity: { id: 4, title: "Maps" } }], bookable: false }],
      error: null,
    });
    await render();
    expect(node.textContent).toContain("sponsorScheduleTab");
    expect(node.textContent).toContain("Maps");
  });

  it("asks a representative who may help teams to publish their profile (H61)", async () => {
    results.set("challenges", { data: [], error: null });
    results.set("merch", { data: [], error: null });
    session.canOffer = true;
    helper.data = { eligible: true, published: false };
    await render();
    expect(links()).toContain("/settings/profile?tab=mentoring");
    expect(node.textContent).toContain("companyHelpOff");
  });

  it("stops asking a representative who said they cannot help (H61)", async () => {
    results.set("challenges", { data: [], error: null });
    results.set("merch", { data: [], error: null });
    session.canOffer = true;
    helper.data = { eligible: true, published: false };
    journey.status = "declined";
    await render();
    expect(node.textContent).toContain("companyMerchAdd");
    expect(node.textContent).not.toContain("companyHelpOff");
  });

  it("separates organisation advice from FAQ questions", async () => {
    results.set("challenges", { data: [], error: null });
    results.set("merch", { data: [], error: null });
    results.set("sponsor-faq", {
      data: [
        {
          kind: "text",
          heading: { en: "Prepare your stand" },
          body: { en: "Bring your materials." },
        },
        { kind: "qa", heading: { en: "When can we arrive?" }, body: { en: "At nine." } },
      ],
      error: null,
    });
    await render();
    const suggestions = [...node.querySelectorAll("section")].find((section) =>
      section.textContent?.includes("companySuggestions"),
    );
    const faq = [...node.querySelectorAll("section")].find((section) =>
      section.textContent?.includes("sponsorFaq"),
    );
    expect(suggestions?.textContent).toContain("Prepare your stand");
    expect(faq?.textContent).toContain("When can we arrive?");
  });

  it("links a manager to the organisation's views, filtered by the company, without personal steps", async () => {
    results.set("challenges", { data: [], error: null });
    results.set("merch", { data: [], error: null });
    session.canOffer = true;
    helper.data = { eligible: true, published: false };
    await render(true);
    expect(links()).toContain("/sponsor-logistics?tab=merch&company=7");
  });

  it.each([
    [false, "/api/challenges/mine"],
    [true, "/api/challenges"],
  ])("reads challenges by permission (manager: %s)", async (canManage, path) => {
    get.mockResolvedValue({
      challenges: [challenge(), challenge({ id: 4, enterprise_id: 8, enterprise_name: "Other" })],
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
