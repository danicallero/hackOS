import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Enterprise } from "../shared";
import { EnterpriseHero } from "./enterprise-hero";

const own = vi.hoisted(() => ({ id: null as number | null }));
vi.mock("@/hooks/use-own-company-id", () => ({ useOwnCompanyId: () => own.id }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ back: vi.fn() }) }));
vi.mock("@/components/common/page-title", () => ({ PageTitle: () => null }));

const enterprise = { id: 7, name: "Acme", kind: "sponsor", website: null } as Enterprise;
const html = () =>
  renderToStaticMarkup(
    <EnterpriseHero enterprise={enterprise} canManage={false} onEdit={vi.fn()} />,
  );

describe("company page back link (H73)", () => {
  it("has none on a representative's only company", () => {
    own.id = 7;
    expect(html()).not.toContain("data-back-link");
  });

  it("returns to the list otherwise", () => {
    own.id = null;
    expect(html()).toContain('href="/enterprises"');
  });
});

describe("company publication state (H45)", () => {
  it("tells a representative the company stays hidden until the reveal", () => {
    own.id = 7;
    expect(html()).toContain("hiddenUntilReveal");
    expect(html()).not.toContain("hiddenOption");
  });

  it("keeps the plain state for sponsor managers", () => {
    own.id = null;
    const markup = renderToStaticMarkup(
      <EnterpriseHero enterprise={enterprise} canManage onEdit={vi.fn()} />,
    );
    expect(markup).toContain("hiddenOption");
  });
});
