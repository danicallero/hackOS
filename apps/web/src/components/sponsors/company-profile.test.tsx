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
  it("shows the company logo at the header size", async () => {
    await render(company({ logoUrl: "https://cdn.test/acme.png" }));
    expect(node.querySelector("h1")?.textContent).toBe("Acme Example Labs");
    expect(node.querySelector(".size-header-mark img")?.getAttribute("src")).toBe(
      "https://cdn.test/acme.png",
    );
  });

  it("falls back to the company's initials without a logo", async () => {
    await render(company());
    expect(node.querySelector(".size-header-mark")?.textContent).toBe("AL");
  });

  it("groups the website and description with the company identity", async () => {
    await render(
      company({
        website: "https://acme.test",
        description: "Autonomous systems for a more resilient, sustainable world.",
      }),
    );
    const header = node.querySelector('[data-slot="page-header"]')?.parentElement;
    expect(header?.querySelector("h1")?.textContent).toBe("Acme Example Labs");
    expect(header?.querySelector('a[href="https://acme.test"]')).not.toBeNull();
    expect(header?.textContent).toContain(
      "Autonomous systems for a more resilient, sustainable world.",
    );
  });
});

describe("company booth status (H44, #935)", () => {
  it("invites to visit the booth until the company is collected", async () => {
    album = { items: [{ enterpriseId: 7, entry: null }] };
    await render(company({ website: "https://acme.test" }));
    expect(node.textContent).toContain("diaryCompanyVisitBooth");
    expect(node.querySelector("button[aria-pressed]")).toBeNull();
    expect(node.querySelector("a[href='https://acme.test']")?.textContent).toBe(
      "acme.test opensInNewTab",
    );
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

  it("renders challenges and representatives as page sections", async () => {
    await render(
      company({
        challenges: [{ id: 12, title: "Best AI", summary: "Ship something smart." }],
        representatives: [
          {
            userId: 5,
            name: "Laura Domínguez",
            firstName: "Laura",
            surname: "Domínguez",
            avatarUrl: null,
          },
        ],
      }),
    );
    expect(node.querySelector("a[href='/challenge/12']")?.textContent).toContain("Best AI");
    expect(node.querySelector("a[href='/people/5?company=7']")?.textContent).toContain(
      "Laura Domínguez",
    );
    expect(node.querySelectorAll("section h2").length).toBe(2);
  });
});
