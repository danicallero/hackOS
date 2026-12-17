import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ me: {} as Record<string, unknown> }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
vi.mock("@/lib/session", () => ({ useSessionContext: () => ({ me: mocks.me }) }));

import { GalleryClosed } from "./gallery-closed";

const markup = (me: Record<string, unknown>) => {
  mocks.me = { capabilities: [], ...me };
  return renderToStaticMarkup(<GalleryClosed title="La galería abre el 21 feb" />);
};

describe("GalleryClosed (H18)", () => {
  it("tells someone without a place what a project needs and where to get it", () => {
    const html = markup({ hasEventAccess: false });
    expect(html).toContain("La galería abre el 21 feb");
    expect(html).toContain("galleryNeedsPlace");
    expect(html).toContain('href="/my-applications"');
  });

  it.each([
    { hasEventAccess: true },
    { hasEventAccess: false, isEnterpriseJudge: true },
  ])("only says when it opens to %o", (me) => {
    const html = markup(me);
    expect(html).toContain("La galería abre el 21 feb");
    expect(html).not.toContain("galleryNeedsPlace");
    expect(html).not.toContain("/my-applications");
  });
});
