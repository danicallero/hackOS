import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Enterprise } from "@/lib/enterprises";
import { EnterpriseHeader } from "./enterprise-header";

const own = vi.hoisted(() => ({ id: null as number | null }));
vi.mock("@/hooks/use-own-company-id", () => ({ useOwnCompanyId: () => own.id }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ back: vi.fn() }) }));
vi.mock("@/components/common/page-title", () => ({ PageTitle: () => null }));

const enterprise = { id: 7, name: "Acme", kind: "sponsor", website: null } as Enterprise;
const html = () =>
  renderToStaticMarkup(
    <EnterpriseHeader enterprise={enterprise} canManage={false} onEdit={vi.fn()} />,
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

  it("does not offer a list when an embedded company has no list to return to", () => {
    own.id = null;
    const markup = renderToStaticMarkup(
      <EnterpriseHeader enterprise={enterprise} canManage={false} onEdit={vi.fn()} embedded />,
    );
    expect(markup).not.toContain("data-back-link");
  });
});

describe("company page publication (H45)", () => {
  const visible = { ...enterprise, visibility: "visible" } as Enterprise;
  const render = (canManage: boolean) =>
    renderToStaticMarkup(
      <EnterpriseHeader enterprise={visible} canManage={canManage} onEdit={vi.fn()} />,
    );

  it("is staff's to set, so a representative is not shown it", () => {
    expect(render(false)).not.toContain("visibleLabel");
    expect(render(true)).toContain("visibleLabel");
  });
});

it("uses the header-size logo and keeps classification out of the header", () => {
  const representativeHtml = html();
  expect(representativeHtml).toContain("size-header-mark");
  expect(representativeHtml).not.toContain("enterpriseKindSponsor");

  const staffHtml = renderToStaticMarkup(
    <EnterpriseHeader enterprise={enterprise} canManage onEdit={vi.fn()} />,
  );
  expect(staffHtml).toContain("size-header-mark");
  expect(staffHtml).not.toContain("enterpriseKindSponsor");
});
