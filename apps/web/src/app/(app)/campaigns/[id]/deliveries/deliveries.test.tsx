import type {
  CampaignAsset,
  CampaignDeliveryDetail,
  CampaignEmailPreview,
} from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import type { EmailContentWarning } from "@hackos/shared/email-content";
import { getAllByRole, getByRole, queryByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { act, type ContextType, useContext } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UnsavedChangesProvider } from "@/components/common/unsaved-changes-provider";
import { ApiError, api, apiFile, apiUpload } from "@/lib/api";
import { toast } from "@/lib/toast";
import { setupEditorPage } from "../editor-test-kit";
import CampaignDeliveryPage from "./[deliveryId]/page";
import { PREVIEW_PAUSE_MS } from "./[deliveryId]/use-email-preview";
import {
  approved,
  audience,
  audienceOptions,
  campaign,
  delivery,
  image,
  listOf,
  refusal,
  text,
} from "./delivery-test-data";

const view = vi.hoisted(() => ({
  caps: new Set<string>(),
  router: { push: vi.fn(), replace: vi.fn() },
}));

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
  apiFile: vi.fn(),
  apiUpload: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => useContext(AppRouterContext) ?? view.router,
  useParams: () => ({ id: "7", deliveryId: "5" }),
  usePathname: () => "/campaigns/7",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => import("@/test/next-link-mock"));
vi.mock("@/lib/session", () => ({
  useCan: (capability: string) => view.caps.has(capability),
  useMe: () => ({ email: "alba@example.com" }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() } }));
vi.mock("@/lib/i18n", () => import("@/test/i18n-keys-mock"));

const { CAMPAIGNS_READ, CAMPAIGNS_WRITE, CAMPAIGNS_APPROVE } = CAPABILITIES;

const page = (changes: Partial<CampaignEmailPreview> = {}): CampaignEmailPreview => ({
  language: "en",
  subject: "Doors open",
  html: "<style>@media (prefers-color-scheme: dark) {}</style><p>See you there</p>",
  text: "See you there\n\nhackOS",
  warnings: [],
  images: [],
  ...changes,
});

/** What the API holds; a test changes it to be someone else working at the same time. */
const stored = {
  campaign: campaign(),
  delivery: delivery(),
  deliveries: listOf<CampaignDeliveryDetail>(),
  assets: listOf<CampaignAsset>(),
  preview: page() as CampaignEmailPreview | ApiError,
};
const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const patch = vi.mocked(api.patch);
const {
  dom,
  person,
  button,
  input,
  saveButton,
  render,
  noButton,
  press,
  choose,
  shows,
  hides,
  save,
  write,
} = setupEditorPage();
let answerPost: (path: string, body?: unknown) => unknown;

function answer(path: string): unknown {
  if (path.endsWith("/pieces")) return listOf();
  if (path.endsWith("/deliveries")) return stored.deliveries;
  if (path.endsWith("/deliveries/5")) return stored.delivery;
  if (path.endsWith("/assets")) return stored.assets;
  if (path.endsWith("/audience/options")) return audienceOptions;
  return stored.campaign;
}

const open = (element = <CampaignDeliveryPage />) => render(element);
/** As in the app, where leaving with something unsaved asks first. */
const openGuarded = (element: React.ReactNode) =>
  open(
    <AppRouterContext.Provider
      value={view.router as unknown as ContextType<typeof AppRouterContext>}
    >
      <UnsavedChangesProvider>{element}</UnsavedChangesProvider>
    </AppRouterContext.Provider>,
  );
const undoLast = () => act(async () => vi.mocked(toast.success).mock.calls.at(-1)?.[1]?.undo?.());
const lastPatch = () => patch.mock.calls.at(-1) as [string, Record<string, unknown>];
const posts = (action: string) => post.mock.calls.filter(([path]) => path.endsWith(action));
const frame = () => document.querySelector("iframe") as HTMLIFrameElement;
const can = (...capabilities: string[]) => {
  view.caps = new Set(capabilities);
};

beforeEach(() => {
  can(CAMPAIGNS_READ, CAMPAIGNS_WRITE, CAMPAIGNS_APPROVE);
  Object.assign(stored, {
    campaign: campaign(),
    delivery: delivery(),
    deliveries: listOf(),
    assets: listOf(),
    preview: page(),
  });
  get.mockImplementation((async (path: string) => answer(path)) as typeof api.get);
  answerPost = () => stored.delivery;
  post.mockImplementation((async (path: string, body?: unknown) => {
    if (path.endsWith("/audience/count")) return new Promise(() => {});
    if (!path.endsWith("/email-preview")) return answerPost(path, body);
    if (stored.preview instanceof ApiError) throw stored.preview;
    return { ...stored.preview, language: (body as { language: string }).language };
  }) as typeof api.post);
  vi.mocked(apiFile).mockResolvedValue(new Blob(["x"], { type: "image/png" }));
});

describe("an email nobody is writing (#1420)", () => {
  it.each([
    ["someone who only reads", [CAMPAIGNS_READ]],
    ["whoever wrote it, once approved", [CAMPAIGNS_READ, CAMPAIGNS_WRITE, CAMPAIGNS_APPROVE]],
  ] as const)("is shown to %s as it arrives, without its source", async (_who, capabilities) => {
    can(...capabilities);
    const items = [{ asset: image(21), source: null }];
    stored.delivery = approved({ en: text({ body: "![Poster](asset:21)" }) }, { items });
    await open();
    expect(frame().srcdoc).toContain("See you there");
    shows("Doors open");
    hides("![Poster](asset:21)");
    hides("campaignEmailFormat");
    hides("poster-21.png");
  });
});

describe("the day it is meant for (#1420)", () => {
  it("is changed where it is read, and leaves the text alone", async () => {
    const put = vi.mocked(api.put);
    stored.delivery = delivery(undefined, { plannedOn: "2099-01-14" });
    put.mockResolvedValue(delivery(undefined, { plannedOn: null }));
    await open();
    await press(/^campaignPlannedOn/);
    await press("clearDate");
    await press("saveChanges");
    expect(put).toHaveBeenCalledWith("/api/campaigns/7/deliveries/5/plan", { plannedOn: null });
    expect(saveButton()).toBeNull();
  });
});

describe("the name of a new one (#1420)", () => {
  it("is its subject the first time it is saved, and stays afterwards", async () => {
    stored.delivery = delivery({}, { name: "campaignUntitledEmail" });
    await open();
    await write("campaignEmailSubject", "Doors open at nine");
    patch.mockResolvedValue(
      delivery({ en: text({ subject: "Doors open at nine" }) }, { name: "Doors", revision: 4 }),
    );
    await save();
    expect(lastPatch()[1]).toMatchObject({ name: "Doors open at nine" });
    await write("campaignEmailSubject", "Another");
    await save();
    expect(lastPatch()[1]).not.toHaveProperty("name");
  });
});

describe("keeping one as a template (#1420)", () => {
  it("copies what is saved and leaves this one as it is", async () => {
    answerPost = () => delivery(undefined, { id: 9, campaignId: 12 });
    await open();
    await press("campaignSaveAsTemplate");
    expect(post).toHaveBeenLastCalledWith("/api/campaigns/deliveries", {
      ...{ kind: "email", name: "Welcome", isTemplate: true },
      copyFrom: { campaignId: 7, deliveryId: 5 },
    });
    expect(input("campaignEmailSubject").value).toBe("Doors open");
  });
});

describe("writing an email (#1420)", () => {
  it("saves only the languages that changed, on the revision it started from", async () => {
    stored.delivery = delivery({ es: text({ subject: "Abrimos" }), en: text() });
    await open();
    await write("campaignEmailSubject", "Doors open at nine");
    await write("campaignEmailPreheader", "Bring your badge");
    const changed = text({ subject: "Doors open at nine", preheader: "Bring your badge" });
    patch.mockResolvedValue(delivery({ es: text(), en: changed }, { revision: 4 }));
    await save();
    expect(lastPatch()).toEqual([
      "/api/campaigns/7/deliveries/5",
      { basedOn: 3, email: { en: changed } },
    ]);
    expect(saveButton()).toBeNull();
  });

  it("keeps as unsaved what is typed while a save is on its way", async () => {
    let finish = (_saved: CampaignDeliveryDetail) => {};
    patch.mockReturnValue(new Promise((resolve) => (finish = resolve as typeof finish)));
    await open();
    await write("campaignEmailSubject", "First");
    await save();
    await act(async () => person.user.type(input("campaignEmailSubject"), " and more"));
    await act(async () => finish(delivery({ en: text({ subject: "First" }) }, { revision: 4 })));
    expect(input("campaignEmailSubject").value).toBe("First and more");
    await save();
    expect(lastPatch()[1]).toMatchObject({ basedOn: 4 });
  });

  it("does not cut a long subject: it says by how much, and does not send it", async () => {
    await open();
    await act(async () => person.user.clear(input("campaignEmailSubject")));
    await act(async () => person.user.click(input("campaignEmailSubject")));
    await act(async () => person.user.paste(`${"x".repeat(151)}\t${"y"}`));
    expect(input("campaignEmailSubject").value).toBe(`${"x".repeat(151)} y`);
    shows("campaignPieceTextOver 3");
    expect(saveButton().disabled).toBe(true);
  });

  it("starts a language from another one, says who gets what, and removes one", async () => {
    await open();
    await choose("tab", /^GL/);
    shows("campaignEmailNoLanguage GL");
    shows("campaignEmailFallback GL EN");
    await press("campaignPieceCopyLanguage EN");
    expect(input("campaignEmailSubject").value).toBe("Doors open");
    await choose("tab", /^EN/);
    await press("campaignPieceRemoveLanguage EN");
    patch.mockResolvedValue(delivery({ gl: text() }, { revision: 4 }));
    await save();
    expect(lastPatch()[1]).toEqual({ basedOn: 3, email: { gl: text(), en: null } });
  });

  it("undoes removing a language, with its text and images, until the text starts again", async () => {
    stored.delivery = delivery(
      { en: text({ body: "asset:21" }), gl: text() },
      { items: [{ asset: image(21), source: null }] },
    );
    await open();
    await press("campaignPieceRemoveLanguage EN");
    expect(document.activeElement?.getAttribute("role")).toBe("tabpanel");
    await press("campaignEmailImageRemove poster-21.png");
    await undoLast();
    expect(input("campaignEmailBody").value).toBe("asset:21");
    expect(saveButton()).toBeNull();

    await press("campaignPieceRemoveLanguage EN");
    vi.mocked(toast.dismiss).mockClear();
    await press("discardAction");
    expect(toast.dismiss).toHaveBeenCalledTimes(1);
  });

  it("does not put the removed text over one written since", async () => {
    await open();
    await press("campaignPieceRemoveLanguage EN");
    await write("campaignEmailSubject", "New");
    await undoLast();
    expect(input("campaignEmailSubject").value).toBe("New");
  });

  it("opens ready to write while it has no language", async () => {
    stored.delivery = delivery({});
    await open();
    noButton("campaignPieceBlankLanguage");
    noButton(/^campaignPieceRemoveLanguage/);
    await write("campaignEmailSubject", "Hello");
    patch.mockResolvedValue(delivery(undefined, { revision: 4 }));
    await save();
    expect(lastPatch()[1]).toMatchObject({ email: { en: { subject: "Hello" } } });
  });

  it("renames it without losing what is being written", async () => {
    await open();
    await write("campaignEmailSubject", "Mine");
    patch.mockResolvedValue(delivery(undefined, { name: "Hello", revision: 4 }));
    await press("name: Welcome");
    await act(async () => person.user.clear(input("name")));
    await act(async () => person.user.type(input("name"), "Hello{Enter}"));
    expect(lastPatch()[1]).toEqual({ basedOn: 3, name: "Hello" });
    expect(input("campaignEmailSubject").value).toBe("Mine");
    hides("campaignEmailConflict");
    await save();
    expect(lastPatch()[1]).toMatchObject({ basedOn: 4 });
  });

  it("only reads for someone who cannot write", async () => {
    can(CAMPAIGNS_READ);
    await open();
    shows("Doors open");
    expect(queryByRole(document.body, "textbox")).toBeNull();
    for (const name of ["campaignEmailCancel", "campaignEmailApprove", /^name/]) noButton(name);
  });
});

describe("images of an email (#1420)", () => {
  it("inserts one where the cursor is, with its description, and attaches it", async () => {
    stored.assets = listOf(
      image(21, { origin: "generated" }),
      image(22, { mimeType: "image/webp", fileName: "logo.webp" }),
    );
    stored.delivery = delivery({ en: text({ body: "Before\n\nAfter" }) });
    await open();
    const body = input("campaignEmailBody") as unknown as HTMLTextAreaElement;
    body.setSelectionRange(6, 6);
    await press("campaignEmailInsertImage");
    hides("logo.webp");
    await press("poster-21.png");
    await press("campaignEmailInsert");
    shows("fieldRequired");
    await act(async () =>
      person.user.type(input("campaignEmailImageAlt"), "A [[big] poster{Enter}"),
    );
    const written = String.raw`Before${"\n\n"}![A \[big\] poster](asset:21)${"\n\n"}After`;
    expect(input("campaignEmailBody").value).toBe(written);
    expect(document.activeElement?.id).toBe("email-en-body");
    patch.mockResolvedValue(delivery());
    await save();
    expect(lastPatch()[1]).toEqual({
      basedOn: 3,
      items: [{ assetId: 21 }],
      email: { en: text({ body: written }) },
    });
  });

  it("writes it as HTML in an HTML email", async () => {
    stored.assets = listOf(image(21));
    stored.delivery = delivery({ en: text({ format: "html", body: "<p>Hi</p>" }) });
    await open();
    await press("campaignEmailInsertImage");
    await press("poster-21.png");
    await act(async () => person.user.type(input("campaignEmailImageAlt"), 'The "big" one{Enter}'));
    expect(input("campaignEmailBody").value).toContain(
      '<img src="asset:21" alt="The &quot;big&quot; one">',
    );
  });

  it("keeps the image chosen after a slow upload, and asks for each one's description", async () => {
    let finish = (_asset: CampaignAsset) => {};
    vi.mocked(apiUpload).mockReturnValue(
      new Promise((resolve) => (finish = resolve as typeof finish)),
    );
    stored.assets = listOf(image(21));
    await open();
    await press("campaignEmailInsertImage");
    const picker = document.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () =>
      person.user.upload(picker, new File(["x"], "a.png", { type: "image/png" })),
    );
    await press("poster-21.png");
    await write("campaignEmailImageAlt", "A poster");
    await act(async () => finish(image(30)));
    await press("campaignEmailInsert");
    expect(input("campaignEmailBody").value).toContain("![A poster](asset:21)");

    await press("campaignEmailInsertImage");
    await press("poster-21.png");
    await write("campaignEmailImageAlt", "A poster");
    await press("campaignEmailOtherImage");
    await press("poster-21.png");
    expect(input("campaignEmailImageAlt").value).toBe("");
  });

  it("removes one only when no language shows it", async () => {
    stored.delivery = delivery(
      { en: text({ body: "![Poster](asset:21)" }), gl: text({ body: "asset:220" }) },
      { items: [21, 22].map((id) => ({ asset: image(id), source: null })) },
    );
    await open();
    shows("campaignEmailImageShownIn EN");
    noButton("campaignEmailImageRemove poster-21.png");
    await press("campaignEmailImageRemove poster-22.png");
    patch.mockResolvedValue(delivery());
    await save();
    expect(lastPatch()[1]).toEqual({ basedOn: 3, items: [{ assetId: 21 }] });
  });
});

describe("an email that changes while someone writes (#1420)", () => {
  const theirs = (changes: Partial<CampaignDeliveryDetail> = {}) =>
    delivery({ en: text({ subject: "Theirs" }), gl: text() }, { revision: 4, ...changes });

  /** Someone else changes the API's side, and the next save is refused. */
  async function refused(code: string, change: object) {
    await (code === "campaign_delivery_canceled" ? openGuarded(<CampaignDeliveryPage />) : open());
    await write("campaignEmailSubject", "Mine");
    Object.assign(stored, change);
    patch.mockRejectedValueOnce(refusal(code));
    await save();
    expect(input("campaignEmailSubject").value).toBe("Mine");
  }

  it("saves mine over theirs without touching the languages I did not write", async () => {
    await refused("campaign_delivery_changed", { delivery: theirs() });
    shows("campaignEmailConflict");
    expect(saveButton().disabled).toBe(true);
    patch.mockResolvedValue(
      delivery({ en: text({ subject: "Mine" }), gl: text() }, { revision: 5 }),
    );
    await press("campaignPieceKeepMine");
    expect(lastPatch()[1]).toEqual({ basedOn: 4, email: { en: text({ subject: "Mine" }) } });
    hides("campaignEmailConflict");
    expect(saveButton()).toBeNull();
    await choose("tab", /^GL/);
    expect(input("campaignEmailSubject").value).toBe("Doors open");
  });

  it("saves mine with the images the other person attached", async () => {
    const items = (...ids: number[]) => ids.map((id) => ({ asset: image(id), source: null }));
    stored.assets = listOf(image(23));
    stored.delivery = delivery(undefined, { items: items(20, 21) });
    await open();
    await press("campaignEmailImageRemove poster-20.png");
    await press("campaignEmailInsertImage");
    await press("poster-23.png");
    await act(async () => person.user.type(input("campaignEmailImageAlt"), "Mine{Enter}"));
    stored.delivery = theirs({ items: items(20, 21, 22) });
    patch.mockRejectedValueOnce(refusal("campaign_delivery_changed"));
    await save();
    patch.mockResolvedValue(delivery(undefined, { revision: 5, items: items(21, 22, 23) }));
    await press("campaignPieceKeepMine");
    expect(lastPatch()[1]).toMatchObject({
      basedOn: 4,
      items: [{ assetId: 21 }, { assetId: 22 }, { assetId: 23 }],
    });
  });

  it("says why saving mine over theirs failed", async () => {
    await refused("campaign_delivery_changed", { delivery: theirs() });
    patch.mockRejectedValueOnce(refusal("internal", 500));
    await press("campaignPieceKeepMine");
    shows("apiErrorServer");
    shows("campaignEmailConflict");
  });

  it("shows theirs beside mine, and discards mine only after confirming it", async () => {
    await refused("campaign_delivery_changed", { delivery: theirs() });
    await press("campaignPieceSeeTheirs");
    const panel = getByRole(document.body, "dialog");
    expect(panel.textContent).toContain("Theirs");
    await act(async () => person.user.keyboard("{Escape}"));
    person.discard = false;
    await press("campaignPieceUseTheirs");
    expect(input("campaignEmailSubject").value).toBe("Mine");
    person.discard = true;
    await press("campaignPieceUseTheirs");
    expect(input("campaignEmailSubject").value).toBe("Theirs");
  });

  it("asks to save again when only the approval changed, and says it will be lost", async () => {
    await refused("campaign_delivery_changed", { delivery: approved() });
    hides("campaignEmailConflict");
    shows("campaignEmailSaveAgain");
    shows("campaignEmailEditingApproved");
    patch.mockResolvedValue(delivery({ en: text({ subject: "Mine" }) }, { revision: 5 }));
    await save();
    expect(lastPatch()[1]).toMatchObject({ basedOn: 4 });
  });

  it("restores an archived campaign and keeps the text to save it", async () => {
    await refused("campaign_archived", { campaign: campaign("archived") });
    shows("campaignRestoreToSave");
    answerPost = () => campaign();
    await press("campaignRestore");
    hides("campaignRestoreToSave");
    patch.mockResolvedValue(delivery());
    await save();
    expect(lastPatch()[1]).toMatchObject({ email: { en: { subject: "Mine" } } });
  });

  it.each([
    [false, "deleteAction", "/api/campaigns/7/deliveries/5", "/campaigns"],
    [true, "campaignTemplateDelete", "/api/campaigns/7", "/campaigns?view=templates"],
  ])("deletes a draft, or the whole template (%s)", async (isTemplate, name, path, back) => {
    stored.campaign = { ...campaign(), isTemplate };
    await open(<CampaignDeliveryPage />);
    await press(name);
    await act(async () =>
      userEvent.click(
        getByRole(getByRole(document.body, "alertdialog"), "button", { name: "deleteAction" }),
      ),
    );
    expect(vi.mocked(api.delete).mock.calls).toEqual([[path]]);
    expect(view.router.push).toHaveBeenCalledWith(back);
  });

  it("does not open the copy once the person has left the email", async () => {
    await refused("campaign_delivery_canceled", {
      delivery: delivery(undefined, { status: "canceled", revision: 4 }),
    });
    let finish = (_copy: CampaignDeliveryDetail) => {};
    answerPost = () => new Promise((resolve) => (finish = resolve as typeof finish));
    patch.mockResolvedValueOnce(delivery(undefined, { id: 9, revision: 2 }));
    await press("campaignEmailCopy");
    await open(<p>elsewhere</p>);
    await act(async () => finish(delivery({}, { id: 9, revision: 1 })));
    expect(lastPatch()[0]).toBe("/api/campaigns/7/deliveries/9");
    expect(view.router.push).not.toHaveBeenCalled();
  });

  it("takes the text of a canceled one to another email, once, even after a failure", async () => {
    await refused("campaign_delivery_canceled", {
      delivery: delivery(undefined, { status: "canceled", revision: 4 }),
    });
    shows("campaignEmailCanceledUnsaved");
    noButton("campaignEmailCancel");
    answerPost = () => delivery({}, { id: 9, revision: 1 });
    patch.mockRejectedValueOnce(refusal("internal", 500));
    await press("campaignEmailCopy");
    expect(input("campaignEmailSubject").value).toBe("Mine");
    patch.mockResolvedValueOnce(delivery(undefined, { id: 9, revision: 2 }));
    await press("campaignEmailCopy");
    expect(posts("/deliveries")).toHaveLength(1);
    expect(lastPatch()).toEqual([
      "/api/campaigns/7/deliveries/9",
      { basedOn: 1, email: { en: text({ subject: "Mine" }) }, audience },
    ]);
    expect(view.router.push.mock.calls[0]?.[0]).toBe("/campaigns/7/deliveries/9");
    hides("unsavedChanges");
  });
});

describe("preview of an email (#1420)", () => {
  const previews = () => posts("/email-preview");
  const pause = async (task: () => Promise<void>) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    person.user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    try {
      await task();
    } finally {
      vi.useRealTimers();
    }
  };
  const wait = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
  const shown = () => vi.waitFor(() => expect(frame()).toBeTruthy());

  it("shows the page in a frame that can do nothing, as phone, computer and text", async () => {
    await open();
    await shown();
    expect(frame().getAttribute("sandbox")).toBe("");
    expect(frame().srcdoc).toContain("@media not all");
    await choose("radio", "dark");
    expect(frame().srcdoc).toContain("@media all");
    shows("campaignEmailDarkHint");
    await choose("radio", "campaignEmailPhone");
    expect(frame().className).toContain("w-[375px]");
    await choose("radio", "campaignEmailText");
    expect(document.querySelector("iframe")).toBeNull();
    expect(document.querySelector("pre")?.textContent).toBe("See you there\n\nhackOS");
    expect(previews()).toHaveLength(1);
  });

  it("asks once after a pause, not on every key", async () => {
    await open();
    await shown();
    await pause(async () => {
      await act(async () => person.user.type(input("campaignEmailBody"), " today"));
      await wait(PREVIEW_PAUSE_MS - 100);
      expect(previews()).toHaveLength(1);
      await wait(200);
    });
    expect(previews()).toHaveLength(2);
    expect(previews()[1][1]).toEqual({
      language: "en",
      content: text({ body: "See you there today" }),
      items: [],
      placeLink: false,
    });
  });

  it("puts the images of a draft in the page, read from their own route", async () => {
    const url = "https://api.example.com/api/public/campaign-images/5.21.x";
    stored.delivery = delivery(undefined, { items: [{ asset: image(21), source: null }] });
    stored.preview = page({ html: `<img src="${url}">`, images: [{ assetId: 21, url }] });
    await open();
    await shown();
    expect(vi.mocked(apiFile).mock.calls[0][0]).toBe("/api/campaigns/7/assets/21/file");
    expect(frame().srcdoc).toBe('<img src="data:image/png;base64,eA==">');
  });

  it("puts the email's font in the page", async () => {
    const html = "src:url(https://hack.example.com/fonts/title.woff2)";
    const blob = async () => new Blob(["x"], { type: "font/woff2" });
    const read = vi.fn().mockResolvedValue({ ok: true, blob });
    vi.stubGlobal("fetch", read);
    stored.preview = page({ html });
    await open();
    await shown();
    expect(read.mock.calls[0][0]).toBe("/fonts/title.woff2");
    expect(frame().srcdoc).toBe("src:url(data:font/woff2;base64,eA==)");
  });

  it("shows the email with another font when its own cannot be read", async () => {
    const html = "src:url(https://hack.example.com/fonts/title.woff2)";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    stored.preview = page({ html });
    await open();
    await shown();
    expect(frame().srcdoc).toBe(html);
  });

  it("says in plain words what the email changes, with the source's text only as text", async () => {
    const detail = "<img src=x onerror=alert(1)>";
    const warnings: EmailContentWarning[] = [{ code: "element_removed", detail, count: 2 }];
    stored.preview = page({ warnings });
    await open();
    await shown();
    const alert = getByRole(dom.container, "alert");
    expect(alert.textContent).toContain("campaignEmailWarning_element_removed");
    expect(alert.querySelector("bdi")?.textContent).toBe(detail);
    expect(alert.textContent).toContain("campaignEmailWarningTimes 2");
  });

  it("offers to try again only when that can help", async () => {
    stored.preview = refusal("email_content_empty", 400);
    await open();
    await vi.waitFor(() => shows("apiError_email_content_empty"));
    noButton("retry");
    stored.preview = new ApiError(429, "too_many_requests", "raw");
    await choose("tab", /^GL/);
    await press("campaignPieceCopyLanguage EN");
    await vi.waitFor(() => shows("apiErrorRateLimited"));
    stored.preview = page();
    await press("retry");
    await shown();
  });

  it("asks for nothing while there is no text", async () => {
    stored.delivery = delivery({ en: text({ body: " " }) });
    await open();
    shows("campaignEmailNothingToPreview");
    expect(previews()).toHaveLength(0);
  });
});

describe("approving an email (#1420)", () => {
  it("approves the revision on screen, once there is nothing left to save", async () => {
    await open();
    await write("campaignEmailSubject", "New");
    expect((button("campaignEmailApprove") as HTMLButtonElement).disabled).toBe(true);
    shows("campaignEmailApproveSaveFirst");
    await press("discardAction");
    answerPost = () => approved();
    await press("campaignEmailApprove");
    expect(posts("/approve").map(([, body]) => body)).toEqual([{ revision: 3 }]);
    shows(/^campaignEmailApprovedBy Noa Lago/);
    noButton("campaignEmailApprove");
  });

  it("asks to look again when someone changed it just before", async () => {
    await open();
    stored.delivery = delivery({ en: text({ subject: "Theirs" }) }, { revision: 4 });
    answerPost = () => {
      throw refusal("campaign_delivery_changed");
    };
    await press("campaignEmailApprove");
    shows("campaignEmailApproveAgain");
    expect(input("campaignEmailSubject").value).toBe("Theirs");
    answerPost = () => approved(undefined, { revision: 5 });
    await press("campaignEmailApprove");
    expect(posts("/approve").at(-1)?.[1]).toEqual({ revision: 4 });
  });

  it("shows each problem in its language and field until it is written again", async () => {
    stored.delivery = delivery(
      { en: text({ subject: "" }), gl: text({ body: "" }) },
      {
        items: [{ asset: image(21), source: null }],
        problems: [
          { assetId: null, language: "en", reason: "subject_missing" },
          { assetId: null, language: "gl", reason: "body_missing" },
          { assetId: 21, reason: "file_archived" },
        ],
      },
    );
    await open();
    shows("campaignEmailApproveFixFirst");
    getByRole(document.body, "tab", { name: /^GL.*campaignPieceProblems 1/ });
    expect(getAllByRole(dom.container, "alert").map((alert) => alert.textContent)).toEqual([
      "campaignDeliveryProblem_subject_missing",
      "campaignDeliveryProblem_file_archived",
    ]);
    await act(async () => person.user.type(input("campaignEmailSubject"), "Hi"));
    hides("campaignDeliveryProblem_subject_missing");
    await choose("tab", /^GL/);
    shows("campaignDeliveryProblem_body_missing");
  });

  it("warns before an approved email is changed, and can leave it as it was", async () => {
    stored.delivery = approved();
    await open();
    expect(queryByRole(document.body, "textbox")).toBeNull();
    noButton(/^name/);
    await press("edit");
    shows("campaignEmailSavingUnapproves");
    await press("campaignEmailKeepApproval");
    expect(queryByRole(document.body, "textbox")).toBeNull();
    expect(patch).not.toHaveBeenCalled();
  });

  it("asks before approving a result that is not public yet (H60)", async () => {
    stored.delivery = delivery(undefined, {
      items: [{ asset: image(21), source: null }],
      problems: [{ assetId: 21, reason: "result_not_public" }],
    });
    answerPost = (_path, body) => {
      const { confirmUnpublishedResult } = body as { confirmUnpublishedResult?: boolean };
      if (!confirmUnpublishedResult) throw refusal("campaign_result_not_public");
      return approved();
    };
    await open();
    shows("campaignDeliveryProblem_result_not_public");
    await press("campaignEmailApprove");
    shows("campaignEmailApproveResultTitle");
    await press("cancel");
    expect(posts("/approve")).toHaveLength(1);
    await press("campaignEmailApprove");
    const dialog = getByRole(document.body, "alertdialog");
    await act(async () =>
      person.user.click(getByRole(dialog, "button", { name: "campaignEmailApprove" })),
    );
    expect(posts("/approve").at(-1)?.[1]).toEqual({ revision: 3, confirmUnpublishedResult: true });
    shows(/^campaignEmailApprovedBy Noa Lago/);
  });

  it("asks for each hidden thing apart, and approves with both accepted (H45, H60)", async () => {
    stored.delivery = delivery(undefined, {
      items: [{ asset: image(21), source: null }],
      problems: [
        { assetId: 21, reason: "result_not_public" },
        { assetId: 21, reason: "company_not_public" },
      ],
    });
    answerPost = (_path, body) => {
      const accepted = body as { confirmUnpublishedResult?: true; confirmHiddenCompany?: true };
      if (!accepted.confirmUnpublishedResult) throw refusal("campaign_result_not_public");
      if (!accepted.confirmHiddenCompany) throw refusal("campaign_company_not_public");
      return approved();
    };
    await open();
    const accept = async (title: string) => {
      const dialog = await vi.waitFor(() =>
        getByRole(document.body, "alertdialog", { name: title }),
      );
      await act(async () =>
        person.user.click(getByRole(dialog, "button", { name: "campaignEmailApprove" })),
      );
    };
    await press("campaignEmailApprove");
    await accept("campaignEmailApproveResultTitle");
    await accept("campaignApproveCompanyTitle");
    expect(posts("/approve").at(-1)?.[1]).toEqual({
      ...{ revision: 3, confirmUnpublishedResult: true, confirmHiddenCompany: true },
    });
  });

  it("withdraws the approval", async () => {
    stored.delivery = approved();
    await open();
    answerPost = () => delivery(undefined, { revision: 5 });
    await press("campaignEmailWithdraw");
    expect(posts("/withdraw-approval")).toHaveLength(1);
    expect(input("campaignEmailSubject").value).toBe("Doors open");
  });

  it.each([
    ["write but not approve", [CAMPAIGNS_READ, CAMPAIGNS_WRITE], "edit", "campaignEmailWithdraw"],
    ["approve but not write", [CAMPAIGNS_READ, CAMPAIGNS_APPROVE], "campaignEmailWithdraw", "edit"],
  ] as const)("gives someone who can %s only their part", async (_who, capabilities, theirs, notTheirs) => {
    can(...capabilities);
    stored.delivery = approved();
    await open();
    expect(button(theirs)).toBeTruthy();
    noButton(notTheirs);
  });
});
