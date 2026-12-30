import { fireEvent, getByLabelText, getByRole, getByText, queryByRole } from "@testing-library/dom";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api } from "@/lib/api";
import { resetServerStateForTests, writeServerState } from "@/lib/server-state";
import { setupReactRoot } from "@/test/react-root";
import { BrandColorsForm } from "./brand-colors-form";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), patch: vi.fn() },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const t = (key: string, values: Record<string, string | number> = {}) =>
  [key, ...Object.values(values)].join(" ");
vi.mock("@/lib/i18n", async (original) => ({
  ...(await original<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ t, language: "en" }),
}));

const onDirtyChange = vi.fn();
const dom = setupReactRoot();

const open = async (stored: object) => {
  vi.mocked(api.get).mockResolvedValue(stored);
  await act(async () => dom.root.render(<BrandColorsForm onDirtyChange={onDirtyChange} />));
};
const input = (name: string) => getByLabelText<HTMLInputElement>(dom.container, name);
const choose = (name: string, value: string) =>
  act(async () => fireEvent.change(input(name), { target: { value } }));
const submit = () => act(async () => fireEvent.submit(dom.container.querySelector("form")!));
const reset = (name: string) =>
  queryByRole(dom.container, "button", { name: `brandColorReset ${name}` });

beforeEach(() => resetServerStateForTests());
afterEach(() => vi.resetAllMocks());

describe("the colors of an edition (#2138)", () => {
  it("sends only what changed, and null for the one that goes back", async () => {
    await open({ accent: "#5b2a86", sky: "#bfe3d0" });
    expect(input("brandColorDark").value).toBe("#141244");
    expect(reset("brandColorDark")).toBeNull();
    await act(async () => reset("brandColorAccent")?.click());
    expect(input("brandColorAccent").value).toBe("#bf2100");
    expect(document.activeElement).toBe(input("brandColorAccent"));
    await choose("brandColorDark", "#102030");
    vi.mocked(api.patch).mockResolvedValue({ dark: "#102030", sky: "#bfe3d0" });
    await submit();
    expect(vi.mocked(api.patch).mock.calls).toEqual([
      ["/api/brand/colors", { dark: "#102030", accent: null }],
    ]);
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it("leaves a color that somebody else saves meanwhile", async () => {
    await open({});
    await choose("brandColorAccent", "#5b2a86");
    await act(async () => writeServerState(["brand", "colors"], { sky: "#bfe3d0" }));
    expect(input("brandColorSky").value).toBe("#bfe3d0");
    expect(input("brandColorAccent").value).toBe("#5b2a86");
    vi.mocked(api.patch).mockResolvedValue({ accent: "#5b2a86", sky: "#bfe3d0" });
    await submit();
    expect(vi.mocked(api.patch).mock.calls).toEqual([["/api/brand/colors", { accent: "#5b2a86" }]]);
  });

  it("does not save a dark color lighter than the others", async () => {
    await open({});
    await choose("brandColorDark", "#ffffff");
    getByText(
      dom.container,
      "brandColorDarkTooLight brandColorLight, brandColorSky, brandColorHighlight",
    );
    await submit();
    expect(api.patch).not.toHaveBeenCalled();
  });

  it("does not save a color that a text cannot be read with, and says which", async () => {
    await open({});
    await choose("brandColorAccent", "#ffcc00");
    getByText(
      dom.container,
      "brandColorUnreadable brandColorLight, brandColorSky, brandColorHighlight",
    );
    expect(input("brandColorAccent").getAttribute("aria-invalid")).toBe("true");
    await submit();
    expect(api.patch).not.toHaveBeenCalled();
  });

  it("keeps what was chosen when it cannot be saved", async () => {
    await open({});
    await choose("brandColorSky", "#bfe3d0");
    vi.mocked(api.patch).mockRejectedValue(new ApiError(500, "internal", "no"));
    await submit();
    expect(input("brandColorSky").value).toBe("#bfe3d0");
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    getByRole(dom.container, "alert");
  });
});
