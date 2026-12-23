import { act } from "react";
import { describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import type { Enterprise } from "@/lib/enterprises";
import { toast } from "@/lib/toast";
import { setupPropertyRows } from "@/test/property-rows";
import { EnterpriseProperties } from "./enterprise-properties";

vi.mock("@/lib/i18n", () => ({
  LOCALE_CODES: { en: "en-GB" },
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/api", () => import("@/test/api-mock"));
const { dom, row, labels, pick, write } = setupPropertyRows();

const enterprise = {
  id: 7,
  name: "Acme",
  website: "https://acme.example",
  kind: "sponsor",
  priority: 1,
  representative_limit: null,
  visibility: "hidden",
  available_from: "2027-02-27T10:00:00.000Z",
} as Enterprise;
const onSaved = vi.fn().mockResolvedValue(undefined);
const render = (canManage: boolean) =>
  act(async () =>
    dom.root.render(
      <EnterpriseProperties enterprise={enterprise} canManage={canManage} onSaved={onSaved} />,
    ),
  );

describe("what a company record lets you change (H43, H44, H45)", () => {
  it("lets a representative change the website, and only read the name", async () => {
    await render(false);
    expect(labels()).toEqual(["name", "websiteLabel"]);
    expect(row("name")).toBeUndefined();
    await write("websiteLabel", "https://new.example");
    expect(api.patch).toHaveBeenCalledWith("/api/enterprises/7", {
      website: "https://new.example",
    });
    expect(onSaved).toHaveBeenCalled();
  });

  it("explains a wrong address or number and sends nothing", async () => {
    await render(true);
    await write("websiteLabel", "acme");
    expect(dom.container.textContent).toContain("invalidUrl");
    await write("priorityLabel", "0");
    expect(dom.container.textContent).toContain("mustBePositiveWholeNumber");
    expect(api.patch).not.toHaveBeenCalled();
  });

  it("clears an optional number", async () => {
    await render(true);
    await write("priorityLabel", "");
    expect(api.patch).toHaveBeenCalledWith("/api/enterprises/7", { priority: null });
  });

  it("clears the date when shown, and Undo brings it back", async () => {
    await render(true);
    await pick("colVisibility", "visibleLabel");
    expect(api.patch).toHaveBeenCalledWith("/api/enterprises/7", {
      visibility: "visible",
      availableFrom: null,
    });
    const [, options] = vi.mocked(toast.success).mock.calls[0];
    await act(async () => (options as { undo: () => void }).undo());
    expect(api.patch).toHaveBeenLastCalledWith("/api/enterprises/7", {
      visibility: "hidden",
      availableFrom: enterprise.available_from,
    });
  });
});
