import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CompanyProfile } from "@/lib/company";
import { CompanyView } from "./company-profile";

let album: unknown;
vi.mock("@/hooks/use-server-resource", () => ({
  useServerResource: (key: unknown[]) => ({
    data: key.includes("company") ? album : undefined,
    reload: vi.fn(),
  }),
}));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));

const company = (overrides: Partial<CompanyProfile> = {}): CompanyProfile => ({
  id: 7,
  name: "Acme Example Labs",
  logoUrl: null,
  logoNegativeUrl: null,
  website: null,
  description: null,
  representatives: [],
  challenges: [],
  activities: [],
  ...overrides,
});

let root: Root;
let node: HTMLDivElement;
beforeEach(() => {
  album = null;
  node = document.createElement("div");
  document.body.append(node);
  root = createRoot(node);
});
afterEach(async () => {
  await act(async () => root.unmount());
  node.remove();
});

const render = (value: CompanyProfile) =>
  act(async () => root.render(<CompanyView company={value} context={null} />));
describe("company record header (H44, H55)", () => {
  it("shows the 40 px logo and no hero backdrop", async () => {
    await render(company({ logoUrl: "https://cdn.test/acme.png" }));
    expect(node.querySelector("h1")?.textContent).toBe("Acme Example Labs");
    expect(node.querySelector(".size-10 img")?.getAttribute("src")).toBe(
      "https://cdn.test/acme.png",
    );
    expect(node.querySelector("[data-hero-bleed]")).toBeNull();
  });

  it("falls back to the company's initials without a logo", async () => {
    await render(company());
    expect(node.querySelector(".size-10")?.textContent).toBe("AL");
  });
});

describe("company booth status (H44, #935)", () => {
  it("invites to visit the booth until the company is collected", async () => {
    album = { items: [{ enterpriseId: 7, entry: null }] };
    await render(company({ website: "https://acme.test" }));
    expect(node.textContent).toContain("diaryCompanyVisitBooth");
    expect(node.querySelector("button[aria-pressed]")).toBeNull();
    expect(node.querySelector("a[href='https://acme.test']")?.textContent).toBe("acme.test");
  });

  it("shows when it was collected and offers the favorite", async () => {
    album = {
      items: [
        { enterpriseId: 7, entry: { id: 1, starred: true, createdAt: "2026-11-14T10:00:00Z" } },
      ],
    };
    await render(company());
    expect(node.textContent).toContain("diaryCollectedOn");
    expect(node.querySelector("button[aria-pressed='true']")).not.toBeNull();
  });
});
