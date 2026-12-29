import type { BrandFile } from "@hackos/shared/brand";
import {
  getByRole,
  getByText,
  queryAllByText,
  queryByRole,
  queryByText,
} from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { ApiError, api, apiFile, apiFileError, apiUpload } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import { stubRadixPointerMethods } from "@/test/radix-pointer-stubs";
import { setupReactRoot } from "@/test/react-root";
import { BrandTab } from "./brand-tab";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), delete: vi.fn() },
  apiUpload: vi.fn(),
  apiFile: vi.fn(),
  apiFileError: vi.fn(),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/viewed-edition", async (original) => ({
  ...(await original<typeof import("@/lib/viewed-edition")>()),
  getViewedEdition: () => "edition-2026",
}));
const t = (key: string, values: Record<string, string | number> = {}) =>
  [key, ...Object.values(values)].join(" ");
vi.mock("@/lib/i18n", async (original) => ({
  ...(await original<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ t, language: "en" }),
}));

const stored = (slot: string, sha256 = "a".repeat(64)): BrandFile => ({
  ...{ slot, sha256, mimeType: "image/png", sizeBytes: 10, width: 700, height: 821 },
  updatedAt: "2026-12-28T10:00:00.000Z",
});
const png = (name: string, type = "image/png") => new File(["x"], name, { type });

const upload = vi.mocked(apiUpload);
const onDirtyChange = vi.fn();
const dom = setupReactRoot();
let user: ReturnType<typeof userEvent.setup>;
/** What the API has. */
let files: Map<string, BrandFile>;

const open = () => act(async () => dom.root.render(<BrandTab onDirtyChange={onDirtyChange} />));
const button = (name: string) => getByRole(document.body, "button", { name });
const click = (name: string) => act(async () => user.click(button(name)));
const choose = (testId: string | null, ...chosen: File[]) => {
  const selector = testId ? `[data-testid="${testId}"]` : 'input[aria-label="uploadFiles"]';
  const input = dom.container.querySelector<HTMLInputElement>(selector);
  if (!input) throw new Error(`no input ${selector}`);
  return act(async () => userEvent.setup({ applyAccept: false }).upload(input, chosen));
};
const inMenu = async (name: string, action: string) => {
  await click(`rowActionsAria ${name}`);
  await act(async () => user.click(getByRole(document.body, "menuitem", { name: action })));
};
const uploadedSlots = () => upload.mock.calls.map(([path]) => path.split("/").at(-1));

beforeEach(() => {
  stubRadixPointerMethods();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  resetServerStateForTests();
  files = new Map();
  vi.mocked(api.get).mockImplementation((async (path: string) =>
    path.endsWith("/colors") ? {} : { items: [...files.values()] }) as typeof api.get);
  upload.mockImplementation((async (path: string) => {
    const slot = path.split("/").at(-1) as string;
    files.set(slot, stored(slot, "b".repeat(64)));
  }) as never);
  user = userEvent.setup();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("the brand of an edition (#2138)", () => {
  it("shows every slot, with the file of the edition being viewed", async () => {
    files.set("characters.emiliaWave", stored("characters.emiliaWave"));
    await open();
    expect(dom.container.querySelectorAll("li")).toHaveLength(52);
    expect(button("brandReplaceNamed brandEmiliaWave")).toBeTruthy();
    expect(button("brandUploadNamed brandLogoHorizontal brandLogoNavy")).toBeTruthy();
    expect(getByText(dom.container, "brandUploadedOf 1 17")).toBeTruthy();
    const [image, ...rest] = dom.container.querySelectorAll("img");
    expect(rest).toHaveLength(0);
    expect(image?.src).toMatch(
      /\/api\/brand\/files\/characters\.emiliaWave\?edition=edition-2026&v=a{64}$/,
    );
  });

  it("uploads to the slot that was chosen, whatever the file is called", async () => {
    await open();
    const picture = button("brandUploadNamed brandCrab");
    await click("brandUploadNamed brandCrab");
    await choose("brand-slot-file", png("final v3.png"));
    expect(uploadedSlots()).toEqual(["characters.crab"]);
    expect(upload.mock.calls[0]?.[2]).toMatchObject({ method: "PUT" });
    // The same element, so whoever pressed it keeps the focus.
    expect(button("brandReplaceNamed brandCrab")).toBe(picture);
    expect(toast.success).toHaveBeenCalledExactlyOnceWith("brandFilesUploaded 1");
  });

  it("puts several where their names say and tells which ones it could not", async () => {
    await open();
    await choose(
      null,
      ...["hackudc-emilia-wave.png", "emilia.png", "cover.png"].map((name) => png(name)),
      ...["crab.png", "crab.svg"].map((name) => png(name)),
    );
    expect(uploadedSlots()).toEqual(["characters.emiliaWave", "characters.emilia"]);
    expect(
      getByText(dom.container, "brandFilesUnmatched cover.png, crab.png, crab.svg"),
    ).toBeTruthy();
    expect(toast.success).toHaveBeenCalledExactlyOnceWith("brandFilesUploaded 2");
  });

  it("asks before several files replace what is there", async () => {
    files.set("characters.crab", stored("characters.crab"));
    await open();
    await choose(null, png("crab.png"), png("shrimp.png"));
    expect(upload).not.toHaveBeenCalled();
    expect(getByText(document.body, "brandReplaceManyDesc brandCrab")).toBeTruthy();
    await click("cancel");
    expect(upload).not.toHaveBeenCalled();

    await choose(null, png("crab.png"), png("shrimp.png"));
    await click("brandReplace");
    expect(uploadedSlots()).toEqual(["characters.crab", "characters.shrimp"]);
  });

  it("does not send what the API would refuse, and says why it refused another", async () => {
    upload.mockRejectedValueOnce(
      new ApiError(400, "bad_request", "raw", {
        ...{ code: "brand_file_proportions", width: 1145, height: 554 },
      }),
    );
    await open();
    await choose(null, png("emilia.jpg", "image/jpeg"), png("crab.png"));
    expect(uploadedSlots()).toEqual(["characters.crab"]);
    expect(getByText(dom.container, "apiError_brand_file_unsupported")).toBeTruthy();
    expect(getByText(dom.container, /^apiError_brand_file_proportions/).textContent).toContain(
      "1145",
    );
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("asks before leaving while something is being uploaded", async () => {
    let finish = () => {};
    upload.mockImplementationOnce(
      (() => new Promise<void>((resolve) => (finish = resolve))) as never,
    );
    await open();
    await choose(null, png("crab.png"));
    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
    await act(async () => finish());
    expect(onDirtyChange).toHaveBeenLastCalledWith(false);
  });

  it("deletes after confirming and leaves the focus on the empty slot", async () => {
    files.set("characters.crab", stored("characters.crab"));
    vi.mocked(api.delete).mockImplementation((async () => void files.clear()) as never);
    await open();
    await inMenu("brandCrab", "deleteAction");
    expect(api.delete).not.toHaveBeenCalled();
    await click("deleteAction");
    expect(api.delete).toHaveBeenCalledExactlyOnceWith("/api/brand/files/characters.crab");
    expect(queryByRole(document.body, "alertdialog")).toBeNull();
    expect(document.activeElement).toBe(button("brandUploadNamed brandCrab"));
  });

  it("says why an image does not show and tries again", async () => {
    files.set("characters.crab", stored("characters.crab"));
    vi.mocked(apiFileError).mockResolvedValue(new ApiError(503, "unavailable", "raw"));
    await open();
    await act(async () => dom.container.querySelector("img")?.dispatchEvent(new Event("error")));
    expect(dom.container.querySelector("img")).toBeNull();
    await inMenu("brandCrab", "retry");
    expect(dom.container.querySelector("img")).toBeTruthy();
    expect(queryByText(dom.container, "couldNotLoadBrandFile")).toBeNull();
  });

  it("shows a typeface with its letters, and what is used where there is none", async () => {
    const family = `brand-${"a".repeat(64)}`;
    const load = vi.fn(async function (this: unknown) {
      return this;
    });
    const created = vi.fn();
    vi.stubGlobal(
      "FontFace",
      class {
        load = load;
        constructor(...args: unknown[]) {
          created(...args);
        }
      },
    );
    const fonts = { add: vi.fn(), delete: vi.fn() };
    Object.defineProperty(document, "fonts", { value: fonts, configurable: true });
    onTestFinished(() => void Reflect.deleteProperty(document, "fonts"));
    const bytes = new ArrayBuffer(4);
    vi.mocked(apiFile).mockResolvedValue({ arrayBuffer: async () => bytes } as Blob);
    files.set("fonts.textBold", {
      ...stored("fonts.textBold"),
      ...{ mimeType: "font/ttf", width: null, height: null },
    });
    await open();
    await vi.waitFor(() => expect(fonts.add).toHaveBeenCalledOnce());
    expect(created).toHaveBeenCalledWith(family, bytes);
    expect(getByText(dom.container, "Aa").style.fontFamily).toBe(family);
    expect(getByText(dom.container, "brandFontInUse Arvo")).toBeTruthy();
    expect(queryAllByText(dom.container, "brandFontInUse brandFontTextBold")).toHaveLength(4);
    await act(async () => dom.root.render(null));
    expect(fonts.delete).toHaveBeenCalledOnce();
  });

  it("takes a font by its name, whatever type the browser gives it", async () => {
    await open();
    await choose(null, png("title-font.ttf", ""), png("text-bold.woff2", "font/woff2"));
    expect(uploadedSlots()).toEqual(["fonts.title"]);
    expect(getByText(dom.container, "apiError_brand_font_unsupported")).toBeTruthy();
    await click("brandUploadNamed brandCrab");
    const picker = dom.container.querySelector<HTMLInputElement>('[data-testid="brand-slot-file"]');
    expect(picker?.accept).toBe("image/png,image/svg+xml");
  });

  it("offers to try again when the list does not load", async () => {
    const answer = vi.mocked(api.get).getMockImplementation() as typeof api.get;
    vi.mocked(api.get).mockImplementation(async (path) => {
      if (path.endsWith("/files")) throw new ApiError(500, "internal", "raw");
      return answer(path);
    });
    await open();
    expect(getByText(dom.container, "couldNotLoadBrand")).toBeTruthy();
    vi.mocked(api.get).mockImplementation(answer);
    await click("retry");
    expect(button("brandUploadNamed brandCrab")).toBeTruthy();
  });
});
