import type { Campaign, CampaignAsset } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { EVENTS } from "@hackos/shared/events";
import { getAllByText, getByRole, getByText, queryByRole, queryByText } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, apiDownload, apiFileError, apiUpload } from "@/lib/api";
import { resetServerStateForTests } from "@/lib/server-state";
import { toast } from "@/lib/toast";
import { stubRadixPointerMethods } from "@/test/radix-pointer-stubs";
import { setupReactRoot } from "@/test/react-root";
import CampaignPage from "./page";

const view = vi.hoisted(() => ({
  caps: new Set<string>(),
  edition: null as string | null,
  onEvent: (_envelope: { data: unknown }) => {},
}));

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  apiUpload: vi.fn(),
  apiDownload: vi.fn(),
  apiFileError: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  useParams: () => ({ id: "7" }),
  usePathname: () => "/campaigns/7",
  useSearchParams: () => new URLSearchParams("view=files"),
}));
vi.mock("next/link", () => import("@/test/next-link-mock"));
vi.mock("@/lib/session", () => ({
  useCan: (capability: string) => view.caps.has(capability),
  useSessionContext: () => ({ status: "authenticated" }),
}));
vi.mock("@/hooks/use-nav-visibility", () => ({ useNavVisibility: () => () => false }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/viewed-edition", async (original) => ({
  ...(await original<typeof import("@/lib/viewed-edition")>()),
  getViewedEdition: () => view.edition,
}));
vi.mock("@/lib/use-event-source", () => ({
  useEventSource: (_scope: string, options: { events: string[]; onEvent: typeof view.onEvent }) => {
    expect(options.events).toEqual([EVENTS.CAMPAIGN_RENDER_CHANGED]);
    view.onEvent = options.onEvent;
  },
}));
const t = (key: string, values: Record<string, string | number> = {}) =>
  [key, ...Object.values(values)].join(" ");
vi.mock("@/lib/i18n", async (original) => ({
  ...(await original<typeof import("@/lib/i18n")>()),
  useLocale: () => ({ t, language: "en" }),
}));

const campaign: Campaign = {
  ...{ id: 7, name: "Open applications", objective: null, status: "active" },
  ...{ createdAt: "2026-12-01T10:00:00.000Z", updatedAt: "2026-12-02T10:00:00.000Z" },
};
const MB = 1024 * 1024;
const image = (id: number, overrides: Partial<CampaignAsset> = {}): CampaignAsset => ({
  ...{ id, campaignId: 7, origin: "uploaded", madeFrom: null, kind: "image" },
  ...{ mimeType: "image/png", sizeBytes: MB, width: 1080, height: 1350, durationMs: null },
  ...{ sha256: "0".repeat(64), fileName: `poster ${id}.png`, status: "active" },
  author: { name: "Alba", surname: "Rey" },
  ...{ createdAt: "2026-12-03T10:00:00.000Z", updatedAt: "2026-12-03T10:00:00.000Z" },
  ...overrides,
});
const clip = image(2, {
  ...{ origin: "generated", kind: "video", mimeType: "video/mp4", durationMs: 75_000 },
  fileName: "clip.mp4",
  madeFrom: { pieceId: 4, pieceName: "Winner", version: 3, language: "gl", format: "story" },
  author: null,
});
const refusal = (status: number, code: string, more = {}) =>
  new ApiError(status, "conflict", "raw", { code, ...more });

const get = vi.mocked(api.get);
const upload = vi.mocked(apiUpload);
const download = vi.mocked(apiDownload);
const dom = setupReactRoot();
let user: ReturnType<typeof userEvent.setup>;

/** The API: one campaign and these files. */
function serve(files: CampaignAsset[], status: Campaign["status"] = "active", total?: number) {
  get.mockImplementation((async (path: string) =>
    path.endsWith("/assets")
      ? { items: files, total: total ?? files.length }
      : { ...campaign, status }) as typeof api.get);
}
const listCalls = () => get.mock.calls.filter(([path]) => path.endsWith("/assets"));
const lastQuery = () => listCalls().at(-1)?.[1]?.query;
const open = () => act(async () => dom.root.render(<CampaignPage />));
const button = (name: string, scope = document.body) => getByRole(scope, "button", { name });
const click = (role: string, name: string, scope = document.body) =>
  act(async () => user.click(getByRole(scope, role, { name })));
const inMenu = async (file: string, action: string) => {
  await click("button", `rowActionsAria ${file}`);
  await click("menuitem", action);
};
const choose = (...files: File[]) =>
  act(async () =>
    userEvent
      .setup({ applyAccept: false })
      .upload(dom.container.querySelector('input[type="file"]') as HTMLInputElement, files),
  );
const file = (name: string, type: string, size = 10) => {
  const made = new File(["x"], name, { type });
  Object.defineProperty(made, "size", { value: size });
  return made;
};
/** A transfer that moves when the test says so, and stops when it is canceled. */
function pendingTransfer(mock: typeof upload | typeof download, optionsAt: number) {
  const control = { progress: (_bytes: number) => {}, finish: () => {} };
  mock.mockImplementationOnce(((...args: unknown[]) => {
    const { signal, onProgress } = args[optionsAt] as {
      signal: AbortSignal;
      onProgress: (bytes: number) => void;
    };
    control.progress = onProgress;
    return new Promise<void>((resolve, reject) => {
      control.finish = resolve;
      signal.addEventListener("abort", () => reject(signal.reason));
    });
  }) as never);
  return control;
}

beforeEach(() => {
  stubRadixPointerMethods();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/campaigns/7?view=files");
  resetServerStateForTests();
  view.caps = new Set([CAPABILITIES.CAMPAIGNS_READ, CAPABILITIES.CAMPAIGNS_WRITE]);
  view.edition = null;
  class Observer {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", Observer);
  vi.stubGlobal("IntersectionObserver", Observer);
  user = userEvent.setup();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe("a campaign's files (#1420)", () => {
  it("shows where each one comes from and what it is", async () => {
    serve([image(1), clip]);
    await open();
    expect(lastQuery()).toMatchObject({ status: "active", kind: undefined, limit: 24, offset: 0 });
    expect(dom.container.querySelector("img")?.getAttribute("loading")).toBe("lazy");

    await click("button", "campaignFileOpen clip.mp4");
    const panel = getByRole(document.body, "dialog");
    for (const value of ["Winner", "3", "Galego", "campaignFormat_story", "1:15", "1 MB"]) {
      expect(getByText(panel, value)).toBeTruthy();
    }
    expect(getByText(panel, "campaignFileAuthorRemoved")).toBeTruthy();
    expect(panel.querySelector("video")?.preload).toBe("metadata");
  });

  it("does not ask for a video until it is near the screen", async () => {
    let arrive = (_entries: { isIntersecting: boolean }[]) => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: typeof arrive) {
          arrive = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    serve([clip]);
    await open();
    expect(dom.container.querySelector("video")).toBeNull();
    await act(async () => arrive([{ isIntersecting: true }]));
    expect(dom.container.querySelector("video")?.preload).toBe("metadata");
  });

  it("asks for a file of the edition being viewed", async () => {
    view.edition = "edition 2025";
    serve([image(1)]);
    await open();
    expect(dom.container.querySelector("img")?.src).toMatch(
      /\/api\/campaigns\/7\/assets\/1\/file\?edition=edition%202025$/,
    );
  });

  it("says why a file cannot be seen", async () => {
    vi.mocked(apiFileError).mockResolvedValue(refusal(409, "campaign_name_not_public"));
    serve([image(1)]);
    await open();
    await act(async () => dom.container.querySelector("img")?.dispatchEvent(new Event("error")));
    expect(getByText(dom.container, "apiError_campaign_name_not_public")).toBeTruthy();
    expect(queryByRole(dom.container, "button", { name: /^retry/ })).toBeNull();
  });

  it("shows a file again after a cut in the connection", async () => {
    vi.mocked(apiFileError).mockResolvedValue(new TypeError("Failed to fetch"));
    serve([image(1)]);
    await open();
    await act(async () => dom.container.querySelector("img")?.dispatchEvent(new Event("error")));
    expect(dom.container.querySelector("img")).toBeNull();
    await click("button", "retry poster 1.png");
    expect(dom.container.querySelector("img")).toBeTruthy();
    expect(queryByRole(dom.container, "button", { name: /^retry/ })).toBeNull();
  });

  it("filters from the first page and offers a way back when nothing is left", async () => {
    serve([image(1)], "active", 60);
    await open();
    await click("button", "next");
    expect(lastQuery()).toMatchObject({ offset: 24 });

    serve([]);
    await act(async () => button("filtersLabel").focus());
    await act(async () => user.keyboard("{Enter}{ArrowDown}{ArrowRight}"));
    expect(getByRole(document.body, "menuitemradio", { name: "campaignFileVideo" })).toBeTruthy();
    await act(async () => user.keyboard("{ArrowDown}{ArrowDown}{Enter}"));
    const videos = listCalls().map(([, options]) => options?.query);
    expect(videos.filter((query) => query?.kind === "video")).toMatchObject([{ offset: 0 }]);
    expect(queryByText(dom.container, "poster 1.png")).toBeNull();
    await click("button", "clearFilters");
    expect(getByText(dom.container, "poster 1.png")).toBeTruthy();
  });

  it("reads the list again when a render of this campaign gives a file", async () => {
    serve([]);
    await open();
    const before = listCalls().length;
    const render = (campaignId: number, assetId: number | null) =>
      act(async () => view.onEvent({ data: { campaignId, renders: [{ assetId }] } }));
    await render(7, null);
    await render(8, 5);
    expect(listCalls()).toHaveLength(before);
    serve([image(5)]);
    await render(7, 5);
    expect(getByText(dom.container, "poster 5.png")).toBeTruthy();
  });

  it("only looks and downloads without permission to write or in an archived campaign", async () => {
    serve([image(1)], "archived");
    await open();
    expect(queryByRole(dom.container, "button", { name: "campaignUploadFiles" })).toBeNull();
    await click("button", "rowActionsAria poster 1.png");
    expect(getByRole(document.body, "menuitem", { name: "campaignFileDownload" })).toBeTruthy();
    expect(queryByRole(document.body, "menuitem", { name: "deleteAction" })).toBeNull();
    expect(queryByRole(document.body, "menuitem", { name: "archive" })).toBeNull();
  });
});

describe("taking a campaign file away (#1420)", () => {
  beforeEach(async () => {
    serve([image(1)]);
    await open();
  });

  it("deletes it only after confirming", async () => {
    await inMenu("poster 1.png", "deleteAction");
    const dialog = getByRole(document.body, "alertdialog");
    expect(getByText(dialog, "campaignFileDeleteTitle poster 1.png")).toBeTruthy();
    expect(api.delete).not.toHaveBeenCalled();
    serve([]);
    await click("button", "deleteAction", dialog);
    expect(api.delete).toHaveBeenCalledWith("/api/campaigns/7/assets/1");
    expect(getByText(dom.container, "campaignNoFilesYet")).toBeTruthy();
  });

  it("explains that a piece uses it and archives it from there", async () => {
    vi.mocked(api.delete).mockRejectedValue(refusal(409, "campaign_asset_in_use"));
    await inMenu("poster 1.png", "deleteAction");
    await click("button", "deleteAction", getByRole(document.body, "alertdialog"));
    const [message, options] = vi.mocked(toast.error).mock.calls[0];
    expect(message).toBe("apiError_campaign_asset_in_use");
    vi.mocked(api.post).mockResolvedValue(image(1, { status: "archived" }));
    await act(async () => (options as { action: { onClick: () => void } }).action.onClick());
    expect(api.post).toHaveBeenCalledWith("/api/campaigns/7/assets/1/archive");
  });
});

describe("uploading campaign files (#1420)", () => {
  beforeEach(async () => {
    serve([]);
    await open();
  });

  it("refuses what the API would refuse without sending it", async () => {
    await choose(
      file("photo.png", "image/png", 5 * MB + 1),
      file("clip.mp4", "video/mp4", 100 * MB + 1),
      file("page.svg", "image/svg+xml"),
    );
    expect(getByText(dom.container, "apiError_file_too_large 5")).toBeTruthy();
    expect(getByText(dom.container, "apiError_file_too_large 100")).toBeTruthy();
    expect(getByText(dom.container, "apiError_campaign_asset_unsupported")).toBeTruthy();
    expect(queryByRole(dom.container, "button", { name: /^retry/ })).toBeNull();
    expect(upload).not.toHaveBeenCalled();
    await click("button", "campaignFileDismiss page.svg");
    expect(queryByText(dom.container, "page.svg")).toBeNull();
  });

  it("sends them one by one, shows how far each is and cancels", async () => {
    const first = pendingTransfer(upload, 2);
    const second = pendingTransfer(upload, 2);
    await choose(file("a.png", "image/png", 200));
    await choose(file("b.png", "image/png", 200));
    expect(upload).toHaveBeenCalledTimes(1);
    expect(getByText(dom.container, "campaignFileWaiting")).toBeTruthy();
    await act(async () => first.progress(101));
    expect(getByText(dom.container, "50 %")).toBeTruthy();

    // The API can have stored it before the cancel arrives.
    serve([image(8)]);
    await click("button", "campaignFileCancel a.png");
    expect(getByText(dom.container, "poster 8.png")).toBeTruthy();
    expect(queryByText(dom.container, "a.png")).toBeNull();
    expect(upload).toHaveBeenCalledTimes(2);
    serve([image(9)]);
    await act(async () => second.finish());
    expect(getByText(dom.container, "poster 9.png")).toBeTruthy();
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it("keeps a failed one to try again", async () => {
    upload.mockRejectedValueOnce(new ApiError(503, "unavailable", "raw"));
    upload.mockResolvedValueOnce(undefined);
    await choose(file("a.png", "image/png"));
    await click("button", "retry a.png");
    expect(upload).toHaveBeenCalledTimes(2);
    expect(queryByText(dom.container, "a.png")).toBeNull();
  });

  it("stops when the person leaves the page", async () => {
    pendingTransfer(upload, 2);
    await choose(file("a.png", "image/png"), file("b.png", "image/png"));
    const signal = upload.mock.calls[0][2]?.signal;
    await act(async () => dom.root.render(null));
    expect(signal?.aborted).toBe(true);
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it("shows Restore when someone archived the campaign meanwhile", async () => {
    upload.mockRejectedValueOnce(refusal(409, "campaign_archived"));
    serve([], "archived");
    await choose(file("a.png", "image/png"));
    expect(button("restore")).toBeTruthy();
    expect(getByText(dom.container, "apiError_campaign_archived")).toBeTruthy();
  });
});

describe("downloading campaign files (#1420)", () => {
  const select = (name: string) => click("checkbox", `campaignFileSelect ${name}`);

  it("downloads one as it is and several in a ZIP, also from two pages", async () => {
    download.mockResolvedValue(new Headers());
    serve([image(1)], "active", 25);
    await open();
    await select("poster 1.png");
    await click("button", "campaignFileDownload");
    expect(download.mock.calls[0].slice(0, 2)).toEqual([
      "/api/campaigns/7/assets/1/file",
      "poster 1.png",
    ]);
    serve([image(3)], "active", 25);
    await click("button", "next");
    await click("button", "campaignFileSelectPage");
    expect(getAllByText(dom.container, "selectedCount 2").length).toBeGreaterThan(0);
    await click("button", "campaignFileDownload");
    expect(download.mock.calls[1][0]).toBe("/api/campaigns/7/assets/files.zip?ids=1,3");
  });

  it("does not offer a ZIP over the limit and says which it is", async () => {
    serve([image(1, { sizeBytes: 400 * MB }), image(3, { sizeBytes: 101 * MB })]);
    await open();
    await select("poster 1.png");
    expect((button("campaignFileDownload") as HTMLButtonElement).disabled).toBe(false);
    await select("poster 3.png");
    expect((button("campaignFileDownload") as HTMLButtonElement).disabled).toBe(true);
    expect(getByText(dom.container, "apiError_campaign_download_limit 50 500")).toBeTruthy();
  });

  it("names the files a refused ZIP is about", async () => {
    download.mockRejectedValue(refusal(409, "campaign_name_not_public", { assetIds: [2] }));
    serve([image(1), clip]);
    await open();
    await click("checkbox", "campaignFileSelect poster 1.png");
    await select("clip.mp4");
    await click("button", "campaignFileDownload");
    expect(getByRole(dom.container, "alert").textContent).toBe(
      "apiError_campaign_name_not_public clip.mp4",
    );
  });

  it("goes on in the other view of the campaign and asks before leaving the page", async () => {
    const zip = pendingTransfer(download, 2);
    serve([image(1), clip]);
    await open();
    await select("poster 1.png");
    await select("clip.mp4");
    await click("button", "campaignFileDownload");
    const signal = download.mock.calls[0][2]?.signal;
    const leave = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    await click("tab", "campaignOverview");
    expect(queryByRole(dom.container, "progressbar")).toBeNull();
    expect(signal?.aborted).toBe(false);
    expect(leave()).toBe(true);
    await click("tab", "campaignFiles");
    expect(getByRole(dom.container, "progressbar")).toBeTruthy();
    await act(async () => zip.finish());
    expect(leave()).toBe(false);
  });

  it("cancels it", async () => {
    pendingTransfer(download, 2);
    serve([image(1), clip]);
    await open();
    await select("poster 1.png");
    await select("clip.mp4");
    await click("button", "campaignFileDownload");
    const signal = download.mock.calls[0][2]?.signal;
    await click("button", "campaignFileCancel campaignFileZip 2");
    expect(signal?.aborted).toBe(true);
    expect(queryByRole(dom.container, "progressbar")).toBeNull();
  });
});
