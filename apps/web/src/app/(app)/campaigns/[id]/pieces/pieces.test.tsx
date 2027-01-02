import { BRAND_SLOTS } from "@hackos/shared/brand";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import type {
  Campaign,
  CampaignAsset,
  CampaignCompany,
  CampaignPiece,
  CampaignPieceContent,
  CampaignPieceDetail,
  CampaignRender,
} from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { fireEvent, getAllByRole, getByRole, queryByRole } from "@testing-library/dom";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { ApiError, api, apiDownload, apiFile, apiUpload } from "@/lib/api";
import { toast } from "@/lib/toast";
import { setupEditorPage } from "../editor-test-kit";
import CampaignPage from "../page";
import CampaignPiecePage from "./[pieceId]/page";
import { PREVIEW_PAUSE_MS } from "./[pieceId]/use-piece-preview";

const view = vi.hoisted(() => ({
  caps: new Set<string>(),
  push: vi.fn(),
  post: vi.fn(),
  draw: vi.fn(),
  live: { scope: "", notify: () => {} },
}));

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: {
    get: vi.fn(),
    // The preview asks by itself, so it stays apart from what someone sends.
    post: (path: string, ...rest: unknown[]) =>
      (path.endsWith("/preview") ? view.draw : view.post)(path, ...rest),
    patch: vi.fn(),
    delete: vi.fn(),
  },
  apiDownload: vi.fn(),
  apiFile: vi.fn(),
  apiUpload: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: view.push, replace: vi.fn() }),
  useParams: () => ({ id: "7", pieceId: "3" }),
  usePathname: () => "/campaigns/7",
  useSearchParams: () => new URLSearchParams("view=pieces"),
}));
vi.mock("next/link", () => import("@/test/next-link-mock"));
vi.mock("@/lib/session", () => ({
  useCan: (capability: string) => view.caps.has(capability),
}));
vi.mock("@/lib/use-event-source", () => ({
  useEventSource: (scope: string, options: { onEvent: (event: object) => void }) => {
    view.live = { scope, notify: () => options.onEvent({}) };
    return { connected: true, hasConnected: true };
  },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() } }));
vi.mock("@/lib/i18n", () => import("@/test/i18n-keys-mock"));

const at = "2026-12-01T10:00:00.000Z";
const { announcement, information, sponsor, sponsors } = CAMPAIGN_TEMPLATES;
const newerSponsor = sponsor.version + 1;
const text = (fields: Record<string, string>, images: Record<string, number> = {}) => ({
  fields,
  images,
});

function campaign(status: Campaign["status"] = "active"): Campaign {
  return {
    id: 7,
    name: "Sponsors",
    objective: null,
    isTemplate: false,
    status,
    createdAt: at,
    updatedAt: at,
  };
}

function piece(
  content: CampaignPieceContent = { en: text({ headline: "Hello", sponsor: "Example Labs" }) },
  {
    number = 1,
    template = sponsor.version,
    ...changes
  }: Partial<CampaignPiece> & {
    number?: number;
    template?: number;
  } = {},
): CampaignPieceDetail {
  const languages = Object.keys(content) as CampaignPiece["languages"];
  const templateId = changes.templateId ?? "sponsor";
  return {
    id: 3,
    campaignId: 7,
    name: "Example Labs",
    templateId,
    status: "active",
    latestVersion: number,
    languages,
    createdAt: at,
    updatedAt: at,
    ...changes,
    version: {
      number,
      template: { id: templateId, version: template },
      languages,
      author: { name: "Alba", surname: "Rey" },
      createdAt: at,
      content,
      missing: {},
    },
  };
}

const file = (changes: Partial<CampaignRender> = {}): CampaignRender => ({
  id: 11,
  campaignId: 7,
  pieceId: 3,
  version: 1,
  template: { id: "sponsor", version: sponsor.version },
  language: "en",
  format: "square",
  output: "png",
  status: "queued",
  progress: 0,
  error: null,
  assetId: null,
  author: null,
  createdAt: at,
  startedAt: null,
  finishedAt: null,
  ...changes,
});

const image = (id: number, changes: Partial<CampaignAsset> = {}) =>
  ({
    id,
    kind: "image",
    origin: "uploaded",
    fileName: `logo-${id}.png`,
    ...changes,
  }) as CampaignAsset;

const company = (enterpriseId: number, name: string, changes: Partial<CampaignCompany> = {}) => ({
  enterpriseId,
  name,
  logoUrl: `/logos/${enterpriseId}.svg`,
  logoNegativeUrl: null,
  kind: "sponsor" as const,
  isPublic: true,
  ...changes,
});

const listOf = <Item,>(...items: Item[]) => ({ items, total: items.length });
const refusal = (code: string, details: object = {}, status = 409) =>
  new ApiError(status, "conflict", "raw", { code, ...details });

/** What the API holds; a test changes it to be someone else working at the same time. */
const stored = {
  campaign: campaign(),
  piece: piece(),
  pieces: listOf<CampaignPiece>(),
  archived: listOf<CampaignPiece>(),
  versions: {} as Record<number, CampaignPieceDetail["version"]>,
  renders: listOf<CampaignRender>(),
  assets: listOf<CampaignAsset>(),
  companies: listOf<CampaignCompany>(),
};
const get = vi.mocked(api.get);
const post: Mock<typeof api.post> = view.post;
const draw: Mock<typeof api.post> = view.draw;
const patch = vi.mocked(api.patch);
const remove = vi.mocked(api.delete);
const {
  dom,
  person,
  button,
  input,
  render: open,
  noButton,
  press,
  choose,
  shows,
  hides,
  save,
  write,
} = setupEditorPage();

function answer(path: string, query: { status?: string; kind?: string } = {}): unknown {
  if (path === "/api/campaigns/companies") return stored.companies;
  const version = /versions\/(\d+)$/.exec(path)?.[1];
  if (version) return stored.versions[Number(version)];
  if (path.endsWith("/versions")) return listOf(...Object.values(stored.versions));
  if (path.endsWith("/renders")) return stored.renders;
  if (path.endsWith("/assets"))
    return listOf(...stored.assets.items.filter(({ kind }) => !query.kind || kind === query.kind));
  if (path.endsWith("/deliveries")) return listOf();
  if (path.endsWith("/pieces"))
    return query.status === "archived" ? stored.archived : stored.pieces;
  return path.endsWith("/pieces/3") ? stored.piece : stored.campaign;
}

/** The template of these tests takes its logo from Empresas until someone wants to upload it. */
async function chooseImage() {
  await press("campaignLogosUploaded");
  await press("campaignChooseImage");
}

const lastPost = () => post.mock.calls.at(-1) as [string, Record<string, unknown>];

beforeEach(() => {
  view.caps = new Set([
    CAPABILITIES.CAMPAIGNS_READ,
    CAPABILITIES.CAMPAIGNS_WRITE,
    CAPABILITIES.CAMPAIGNS_RENDER,
  ]);
  Object.assign(stored, {
    campaign: campaign(),
    piece: piece(),
    pieces: listOf(),
    archived: listOf(),
    versions: { 1: piece().version },
    renders: listOf(),
    assets: listOf(),
    companies: listOf(),
  });
  get.mockImplementation((async (
    path: string,
    options?: { query?: { status?: string; kind?: string } },
  ) => answer(path, options?.query)) as typeof api.get);
  vi.mocked(apiFile).mockResolvedValue(new Blob(["x"]));
  draw.mockResolvedValue({ html: "<p>Drawn</p>", stillAtSeconds: 4 });
});

describe("pieces of a campaign (#1420)", () => {
  it("lists them, each opening its editor, and the archived ones apart", async () => {
    stored.pieces = listOf(piece());
    stored.archived = listOf(piece(undefined, { id: 4, name: "Old one", status: "archived" }));
    await open(<CampaignPage />);
    const link = getByRole(dom.container, "link", { name: /^Example Labs/ });
    expect(link.getAttribute("href")).toBe("/campaigns/7/pieces/3");
    hides("Old one");
    await press("campaignPiecesArchived");
    shows("Old one");
  });

  it("archives one, which moves to the other list", async () => {
    stored.pieces = listOf(piece());
    post.mockImplementation((async () => {
      const archived = piece(undefined, { status: "archived" });
      Object.assign(stored, { pieces: listOf(), archived: listOf(archived) });
      return archived;
    }) as typeof api.post);
    await open(<CampaignPage />);
    noButton("campaignPiecesArchived");
    await press("rowActionsAria Example Labs");
    await choose("menuitem", "archive");
    expect(lastPost()[0]).toBe("/api/campaigns/7/pieces/3/archive");
    shows("noActiveCampaignPieces");
    await press("campaignPiecesArchived");
    shows("Example Labs");
  });

  it.each([
    ["someone who only reads", "active", CAPABILITIES.CAMPAIGNS_RENDER],
    ["an archived campaign", "archived", CAPABILITIES.CAMPAIGNS_WRITE],
  ] as const)("offers no change to %s", async (_who, status, capability) => {
    view.caps = new Set([CAPABILITIES.CAMPAIGNS_READ, capability]);
    stored.campaign = campaign(status);
    stored.pieces = listOf(piece());
    await open(<CampaignPage />);
    shows("Example Labs");
    noButton("create");
    noButton(/rowActionsAria/);
  });
});

describe("deleting a piece (#1420)", () => {
  const confirm = async () => {
    await choose("menuitem", "deleteAction");
    await act(async () =>
      person.user.click(
        getByRole(getByRole(document.body, "alertdialog"), "button", { name: "deleteAction" }),
      ),
    );
  };

  it("asks first, and goes back to the list", async () => {
    await open(<CampaignPiecePage />);
    await press("moreActions");
    await confirm();
    expect(remove.mock.calls).toEqual([["/api/campaigns/7/pieces/3"]]);
    expect(toast.success).toHaveBeenCalledWith("campaignPieceWasDeleted");
    expect(view.push).toHaveBeenCalledWith("/campaigns?view=designs");
  });

  it("offers to archive one that is in use, which stays", async () => {
    stored.pieces = listOf(piece());
    remove.mockRejectedValue(refusal("campaign_piece_in_use"));
    await open(<CampaignPage />);
    await press("rowActionsAria Example Labs");
    await confirm();
    shows("Example Labs");
    const [, options] = vi.mocked(toast.error).mock.calls.at(-1) as unknown as [
      string,
      { action: { label: string; onClick: () => void } },
    ];
    expect(options.action.label).toBe("archive");
    post.mockResolvedValue(piece(undefined, { status: "archived" }));
    await act(async () => options.action.onClick());
    expect(lastPost()[0]).toBe("/api/campaigns/7/pieces/3/archive");
  });

  it("can delete an archived one", async () => {
    stored.piece = piece(undefined, { status: "archived" });
    await open(<CampaignPiecePage />);
    await press("moreActions");
    expect(queryByRole(document.body, "menuitem", { name: "archive" })).toBeNull();
    await confirm();
    expect(remove).toHaveBeenCalledOnce();
  });
});

describe("writing a piece (#1420)", () => {
  it("shows what its template takes, with the length each text can have", async () => {
    await open(<CampaignPiecePage />);
    shows("campaignPieceTextLength 5 40");
    await write("campaignField_headline", "x".repeat(43));
    shows("campaignPieceTextOver 3");
    expect(input("campaignField_headline").getAttribute("aria-invalid")).toBe("true");
    await press("campaignPieceMore");
    await choose("combobox", /^campaignField_logoSurface/);
    await choose("option", "campaignValue_logoSurface_dark");
    post.mockResolvedValue(piece(undefined, { number: 2 }));
    await save();
    expect(lastPost()).toEqual([
      "/api/campaigns/7/pieces/3/versions",
      {
        basedOn: 1,
        templateVersion: sponsor.version,
        content: {
          en: text({
            headline: "x".repeat(43),
            sponsor: "Example Labs",
            logoSurface: "dark",
          }),
        },
      },
    ]);
  });

  it("takes a number in one line, without counting its characters", async () => {
    stored.piece = piece({ en: text({ number: "3", after: "days" }) }, { templateId: "countdown" });
    await open(<CampaignPiecePage />);
    const number = input("campaignField_number");
    expect(number.tagName).toBe("INPUT");
    expect(number.getAttribute("inputmode")).toBe("numeric");
    hides("campaignPieceTextLength 1 500");
    shows("campaignPieceTextLength 4 16");
  });

  it("asks for each point together with its detail and its figure", async () => {
    stored.piece = piece(
      { en: text({}) },
      { templateId: "information", template: information.version },
    );
    await open(<CampaignPiecePage />);
    expect(input("campaignField_headline").getAttribute("placeholder")).toBe(
      "What you need to know",
    );
    await press("campaignPieceMore");
    const labels = [...document.querySelectorAll("label")].map(({ textContent }) => textContent);
    const points = labels.flatMap(
      (label) => /campaignField_(item\w+)/.exec(label ?? "")?.[1] ?? [],
    );
    expect(points.slice(0, 7)).toEqual([
      ...["item1", "item1Detail", "item1Figure", "item2", "item2Detail", "item2Figure", "item3"],
    ]);
    expect(points).toHaveLength(18);
  });

  it("adds a language from another one, with what is still missing beside the field", async () => {
    await open(<CampaignPiecePage />);
    await choose("tab", /GL/);
    shows("campaignPieceNoLanguage GL");
    await press("campaignPieceCopyLanguage EN");
    await act(async () => person.user.clear(input("campaignField_headline")));
    shows("Hello");
    await write("campaignField_headline", "Ola");
    post.mockResolvedValue(piece());
    await save();
    expect(lastPost()[1].content).toEqual({
      en: text({ headline: "Hello", sponsor: "Example Labs" }),
      gl: text({ headline: "Ola", sponsor: "Example Labs" }),
    });
  });

  it("removes a language with an Undo that lasts while it cannot overwrite anything", async () => {
    stored.piece = piece({ en: text({ headline: "Hello" }), gl: text({ headline: "Ola" }) });
    vi.mocked(toast.success).mockReturnValue("removed");
    await open(<CampaignPiecePage />);
    await choose("tab", /GL/);
    await write("campaignField_headline", "Boas");
    await press("campaignPieceRemoveLanguage GL");
    shows("campaignPieceNoLanguage GL");
    expect(document.activeElement?.getAttribute("role")).toBe("tabpanel");

    const [message, options] = vi.mocked(toast.success).mock.calls[0];
    expect(message).toBe("campaignLanguageRemoved GL");
    expect(toast.dismiss).not.toHaveBeenCalled();
    await act(async () => options?.undo?.());
    expect(input("campaignField_headline").value).toBe("Boas");

    await press("campaignPieceRemoveLanguage GL");
    vi.mocked(toast.dismiss).mockClear();
    await press("campaignPieceBlankLanguage");
    expect(toast.dismiss).toHaveBeenCalledWith("removed");
    expect(document.activeElement?.getAttribute("role")).toBe("tabpanel");
  });

  it("undoes removing a language, with its text", async () => {
    stored.piece = piece({ en: text({ headline: "Hello" }), gl: text({ headline: "Ola" }) });
    await open(<CampaignPiecePage />);
    await press("campaignPieceRemoveLanguage EN");
    shows("campaignPieceNoLanguage EN");
    await act(async () => vi.mocked(toast.success).mock.calls.at(-1)?.[1]?.undo?.());
    expect(input("campaignField_headline").value).toBe("Hello");
    expect(document.querySelector("[data-shortcut-save]")).toBeNull();
  });

  it("keeps as unsaved what is typed while a save is on its way", async () => {
    let finish = (_saved: CampaignPieceDetail) => {};
    post.mockReturnValue(new Promise((resolve) => (finish = resolve as typeof finish)));
    await open(<CampaignPiecePage />);
    await write("campaignField_headline", "First");
    await save();
    await act(async () => person.user.type(input("campaignField_headline"), " and more"));
    const saved = { en: text({ headline: "First", sponsor: "Example Labs" }) };
    await act(async () => finish(piece(saved, { number: 2 })));
    expect(input("campaignField_headline").value).toBe("First and more");
    await save();
    expect(lastPost()[1]).toMatchObject({ basedOn: 2 });
  });

  it("renames it without a new version", async () => {
    const { version: _version, ...renamed } = piece(undefined, { name: "Welcome" });
    patch.mockResolvedValue(renamed);
    await open(<CampaignPiecePage />);
    await press("name: Example Labs");
    await act(async () => person.user.clear(input("name")));
    await act(async () => person.user.type(input("name"), "Welcome{Enter}"));
    expect(patch).toHaveBeenCalledWith("/api/campaigns/7/pieces/3", { name: "Welcome" });
    expect(getByRole(dom.container, "heading", { level: 1 }).textContent).toBe("Welcome");
    expect(input("campaignField_headline").value).toBe("Hello");
  });

  it("keeps what the template no longer takes until someone removes it", async () => {
    stored.piece = piece({ en: text({ headline: "Hello", slogan: "Old words" }) });
    post.mockResolvedValue(piece());
    await open(<CampaignPiecePage />);
    shows("Old words");
    await press("remove");
    await save();
    expect(lastPost()[1].content).toEqual({ en: text({ headline: "Hello" }) });
  });

  it("only reads for someone who cannot write", async () => {
    view.caps = new Set([CAPABILITIES.CAMPAIGNS_READ]);
    await open(<CampaignPiecePage />);
    shows("Hello");
    expect(queryByRole(document.body, "textbox")).toBeNull();
    for (const name of ["archive", "campaignGenerateFiles", /^name/]) noButton(name);
  });

  it("reads a piece whose template is gone, without offering to change it", async () => {
    stored.piece = piece({ en: text({ slogan: "Old words" }) }, { templateId: "retired" });
    await open(<CampaignPiecePage />);
    shows("apiError_campaign_template_unknown");
    shows("Old words");
    noButton("campaignGenerateFiles");
  });
});

describe("a piece that changes while someone writes (#1420)", () => {
  const theirs = () =>
    piece({ en: text({ headline: "Theirs", sponsor: "Example Labs" }) }, { number: 2 });
  /** Someone else changes the API's side, and the next save is refused. */
  async function refused(code: string, change: object, details = {}) {
    await open(<CampaignPiecePage />);
    await write("campaignField_headline", "Mine");
    Object.assign(stored, change);
    post.mockRejectedValueOnce(refusal(code, details));
    await save();
    expect(input("campaignField_headline").value).toBe("Mine");
  }

  it("takes a newer version by itself only when nothing was written", async () => {
    await open(<CampaignPiecePage />);
    patch.mockRejectedValue(refusal("campaign_piece_changed"));
    stored.piece = theirs();
    await press("name: Example Labs");
    await act(async () => person.user.type(input("name"), " 2{Enter}"));
    expect(input("campaignField_headline").value).toBe("Theirs");
    hides(/campaignPieceConflict/);
  });

  it("saves mine on top of theirs", async () => {
    await refused("campaign_piece_changed", { piece: theirs() });
    shows("campaignPieceConflict Alba Rey 2");
    expect(document.querySelector("[data-shortcut-save]")?.hasAttribute("disabled")).toBe(true);
    const mine = { en: text({ headline: "Mine", sponsor: "Example Labs" }) };
    post.mockResolvedValue(piece(mine, { number: 3 }));
    await press("campaignPieceKeepMine");
    expect(lastPost()[1]).toMatchObject({ basedOn: 2, content: mine });
    hides(/campaignPieceConflict/);
  });

  it("discards mine only after confirming it", async () => {
    await refused("campaign_piece_changed", { piece: theirs() });
    person.discard = false;
    await press("campaignPieceUseTheirs");
    expect(input("campaignField_headline").value).toBe("Mine");
    person.discard = true;
    await press("campaignPieceUseTheirs");
    expect(input("campaignField_headline").value).toBe("Theirs");
    hides(/campaignPieceConflict/);
  });

  it.each([
    [
      "campaign",
      "campaign_archived",
      { campaign: campaign("archived") },
      "campaignRestore",
      "/api/campaigns/7/restore",
      campaign(),
    ],
    [
      "piece",
      "campaign_piece_archived",
      { piece: piece(undefined, { status: "archived" }) },
      "campaignPieceRestore",
      "/api/campaigns/7/pieces/3/restore",
      piece(),
    ],
  ] as const)("restores an archived %s and keeps the text to save it", async (...args) => {
    const [, code, change, action, path, restored] = args;
    await refused(code, change);
    post.mockResolvedValueOnce(restored);
    await press(action);
    expect(lastPost()[0]).toBe(path);
    hides("campaignRestoreToSave");
    hides(`apiError_${code}`);
    post.mockResolvedValueOnce(theirs());
    await save();
    expect(lastPost()[1]).toMatchObject({ content: { en: { fields: { headline: "Mine" } } } });
  });

  it("saves with a template newer than this page, then asks to reload it", async () => {
    await refused("campaign_template_changed", {}, { currentVersion: newerSponsor });
    shows("campaignPieceTemplateChanged");
    const mine = { en: text({ headline: "Mine", sponsor: "Example Labs" }) };
    post.mockResolvedValue(piece(mine, { number: 2, template: newerSponsor }));
    await press("campaignPieceSaveWithTemplate");
    expect(lastPost()[1]).toMatchObject({ templateVersion: newerSponsor, content: mine });
    hides("campaignPieceTemplateChanged");
    shows("campaignPieceOldPage");
  });

  it("starts from an old version on top of the latest one, also while in conflict", async () => {
    stored.versions = { 1: piece().version, 2: theirs().version };
    await refused("campaign_piece_changed", { piece: theirs() });
    await press("versionHistory");
    await press(/^campaignPieceVersion 1/);
    await press("campaignPieceStartFromVersion");
    expect(input("campaignField_headline").value).toBe("Hello");
    hides(/campaignPieceConflict/);
    post.mockResolvedValue(piece(undefined, { number: 3 }));
    await save();
    expect(lastPost()[1]).toMatchObject({ basedOn: 2 });
  });
});

describe("images of a piece (#1420)", () => {
  const picker = () => document.querySelector('input[type="file"]') as HTMLInputElement;

  it("offers only uploaded images and puts the chosen one in the piece", async () => {
    stored.assets = listOf(
      image(21),
      image(22, { kind: "video", fileName: "clip.mp4" }),
      image(23, { origin: "generated", fileName: "made.png" }),
    );
    post.mockResolvedValue(piece());
    await open(<CampaignPiecePage />);
    await chooseImage();
    hides("clip.mp4");
    hides("made.png");
    await press("logo-21.png");
    await save();
    expect(lastPost()[1].content).toMatchObject({ en: { images: { logo: 21 } } });
  });

  it("lists a slow upload without using it when another image was chosen meanwhile", async () => {
    let finish = (_asset: CampaignAsset) => {};
    vi.mocked(apiUpload).mockReturnValue(
      new Promise((resolve) => (finish = resolve as typeof finish)),
    );
    stored.assets = listOf(image(21));
    post.mockResolvedValue(piece());
    await open(<CampaignPiecePage />);
    await chooseImage();
    await act(async () =>
      person.user.upload(picker(), new File(["x"], "a.png", { type: "image/png" })),
    );
    await press("logo-21.png");
    stored.assets = listOf(image(30), image(21));
    await act(async () => finish(image(30)));
    await press("campaignChangeImage");
    shows("logo-30.png");
    await save();
    expect(lastPost()[1].content).toMatchObject({ en: { images: { logo: 21 } } });
  });

  it("uploads one and uses it, and refuses one too big without sending it", async () => {
    vi.mocked(apiUpload).mockResolvedValue(image(30));
    await open(<CampaignPiecePage />);
    await chooseImage();
    const big = new File(["x"], "big.png", { type: "image/png" });
    Object.defineProperty(big, "size", { value: 6 * 1024 * 1024 });
    await act(async () => person.user.upload(picker(), big));
    shows("fileTooLarge 5");
    expect(apiUpload).not.toHaveBeenCalled();
    await act(async () =>
      person.user.upload(picker(), new File(["x"], "a.png", { type: "image/png" })),
    );
    expect(vi.mocked(apiUpload).mock.calls[0][0]).toBe("/api/campaigns/7/assets");
    expect(getByRole(document.body, "img", { name: "campaignImage_logo" })).toBeTruthy();
  });
});

describe("an upload that ends late (#1420)", () => {
  let finish = (_asset: CampaignAsset) => {};

  async function uploading(language: string) {
    vi.mocked(apiUpload).mockReturnValue(
      new Promise((resolve) => (finish = resolve as typeof finish)),
    );
    stored.assets = listOf(image(21));
    const written = { en: text({ headline: "Hello" }), gl: text({ headline: "Ola" }) };
    stored.piece = piece(written, { number: 2 });
    stored.versions = { 1: piece(written).version, 2: stored.piece.version };
    await open(<CampaignPiecePage />);
    await choose("tab", new RegExp(language));
    await chooseImage();
    const picker = document.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () =>
      person.user.upload(picker, new File(["x"], "a.png", { type: "image/png" })),
    );
  }
  const content = async () => {
    await act(async () => finish(image(30)));
    post.mockResolvedValue(piece());
    await save();
    return lastPost()[1].content;
  };

  it("does not replace the image chosen meanwhile", async () => {
    await uploading("EN");
    await press("logo-21.png");
    expect(await content()).toMatchObject({ en: { images: { logo: 21 } } });
  });

  it("does not bring back the language removed meanwhile", async () => {
    await uploading("GL");
    await press("campaignPieceRemoveLanguage GL");
    expect(await content()).toEqual({ en: text({ headline: "Hello" }) });
  });

  it("does not change the version the piece started from meanwhile", async () => {
    await uploading("EN");
    await press("versionHistory");
    await press(/^campaignPieceVersion 1/);
    await press("campaignPieceStartFromVersion");
    await write("campaignField_headline", "Mine");
    expect(await content()).toEqual({
      en: text({ headline: "Mine" }),
      gl: text({ headline: "Ola" }),
    });
  });
});

describe("files of a piece (#1420)", () => {
  const generate = async () => {
    await press("campaignGenerateFiles");
    await choose("checkbox", /campaignFormat_square/);
    await press("campaignGenerateCount 1");
  };

  it("asks for the chosen languages, formats and outputs of the saved version", async () => {
    post.mockResolvedValue(listOf(file()));
    await open(<CampaignPiecePage />);
    await generate();
    expect(lastPost()).toEqual([
      "/api/campaigns/7/pieces/3/versions/1/renders",
      { languages: ["en"], formats: ["square"], outputs: ["png"] },
    ]);
  });

  it("waits for the changes to be saved", async () => {
    await open(<CampaignPiecePage />);
    await write("campaignField_headline", "Mine");
    expect(button("campaignGenerateFiles").hasAttribute("disabled")).toBe(true);
    shows("campaignFilesSaveFirst");
  });

  it("follows the progress live, to the file", async () => {
    stored.renders = listOf(file());
    await open(<CampaignPiecePage />);
    shows("campaignFileQueued");
    expect(view.live.scope).toBe("campaigns");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const event = async (change: Partial<CampaignRender>) => {
      stored.renders = listOf(file(change));
      await act(async () => {
        view.live.notify();
        await vi.advanceTimersByTimeAsync(1_000);
      });
    };
    try {
      await event({ status: "running", progress: 40 });
      const bar = getByRole(dom.container, "progressbar");
      expect(bar.getAttribute("aria-valuenow")).toBe("40");
      await event({ status: "succeeded", progress: 100, assetId: 50 });
    } finally {
      vi.useRealTimers();
    }
    shows("campaignFileReady");
    await press(/^campaignDownloadFile/);
    expect(vi.mocked(apiDownload).mock.calls[0][0]).toBe("/api/campaigns/7/assets/50/file");
  });

  it("cancels one that has not finished", async () => {
    stored.renders = listOf(file());
    post.mockResolvedValue(file({ status: "canceled" }));
    await open(<CampaignPiecePage />);
    stored.renders = listOf(file({ status: "canceled" }));
    await press(/^campaignCancelFile/);
    expect(lastPost()[0]).toBe("/api/campaigns/7/renders/11/cancel");
    shows("campaignFileCanceled");
  });

  it("says why one failed and asks for just that one again", async () => {
    stored.renders = listOf(file({ status: "failed", error: "campaign_render_timeout" }));
    post.mockResolvedValue(listOf(file()));
    await open(<CampaignPiecePage />);
    shows("apiError_campaign_render_timeout");
    await press(/^campaignGenerateAgain/);
    expect(lastPost()[1]).toEqual({ languages: ["en"], formats: ["square"], outputs: ["png"] });
  });

  it("shows each problem in its language and field, until it is changed", async () => {
    stored.piece = piece({ en: text({ headline: "Hello" }), gl: text({ headline: "Ola" }) });
    const missing = { language: "gl", reason: "missing" };
    const problems = [
      { ...missing, part: "field", name: "sponsor" },
      { ...missing, part: "image", name: "logo" },
    ];
    post.mockRejectedValue(refusal("campaign_render_invalid", { problems }, 400));
    await open(<CampaignPiecePage />);
    await press("campaignGenerateFiles");
    await choose("checkbox", /campaignFormat_square/);
    await press("campaignGenerateCount 2");
    const tab = getByRole(document.body, "tab", { name: /GL.*campaignPieceProblems 2/ });
    expect(tab.getAttribute("aria-selected")).toBe("true");
    expect(getAllByRole(dom.container, "alert")).toHaveLength(2);
    await vi.waitFor(() =>
      expect(document.activeElement?.id).toBe(input("campaignField_sponsor").id),
    );
    await write("campaignField_sponsor", "Example Labs");
    expect(getAllByRole(dom.container, "alert")).toHaveLength(1);
  });

  it("takes to the problem that refuses to generate one again, until one is accepted", async () => {
    stored.renders = listOf(file({ status: "failed", error: "campaign_render_timeout" }));
    const problem = { language: "en", part: "field", name: "sponsor", reason: "missing" };
    post.mockRejectedValueOnce(refusal("campaign_render_invalid", { problems: [problem] }, 400));
    await open(<CampaignPiecePage />);
    await press(/^campaignGenerateAgain/);
    expect(document.activeElement).toBe(input("campaignField_sponsor"));
    expect(getAllByRole(dom.container, "alert")).toHaveLength(1);
    expect(toast.error).not.toHaveBeenCalled();

    post.mockResolvedValue(listOf(file()));
    await press(/^campaignGenerateAgain/);
    expect(queryByRole(dom.container, "alert")).toBeNull();
  });

  it("names what the brand lacks, unless it lacks nearly everything (#2138)", async () => {
    const lacks = (slots: string[]) => refusal("campaign_brand_missing", { slots }, 409);
    post.mockRejectedValueOnce(lacks(["characters.octopus", "logos.horizontal-cream"]));
    await open(<CampaignPiecePage />);
    await generate();
    expect(getByRole(document.body, "alert").textContent).toContain(
      "campaignBrandMissing brandOctopus, brandLogoHorizontal brandLogoCream",
    );
    post.mockRejectedValueOnce(lacks(BRAND_SLOTS.map(({ key }) => key)));
    await press(/^campaignGenerateCount/);
    expect(getByRole(document.body, "alert").textContent).toContain(
      "apiError_campaign_brand_missing",
    );
  });

  it("says why it cannot generate one again, until it can", async () => {
    stored.renders = listOf(file({ status: "failed", error: "campaign_render_timeout" }));
    vi.mocked(toast.error).mockReturnValue("failed");
    post.mockRejectedValueOnce(refusal("campaign_render_limit"));
    await open(<CampaignPiecePage />);
    await press(/^campaignGenerateAgain/);
    expect(vi.mocked(toast.error).mock.calls[0][0]).toBe("apiError_campaign_render_limit");
    post.mockResolvedValue(listOf(file()));
    await press(/^campaignGenerateAgain/);
    expect(toast.dismiss).toHaveBeenCalledWith("failed");
  });

  it("explains calmly that this server cannot generate files", async () => {
    post.mockRejectedValue(refusal("campaign_render_not_configured", {}, 503));
    await open(<CampaignPiecePage />);
    await generate();
    shows("campaignRenderNotConfigured");
    expect(queryByRole(document.body, "alert")).toBeNull();
    noButton("campaignGenerateFiles");

    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      stored.renders = listOf(file());
      await act(async () => {
        view.live.notify();
        await vi.advanceTimersByTimeAsync(1_000);
      });
    } finally {
      vi.useRealTimers();
    }
    hides("campaignRenderNotConfigured");
    expect(button("campaignGenerateFiles")).toBeTruthy();
  });

  it("keeps the panel and the choice when there are too many in the queue", async () => {
    post.mockRejectedValue(refusal("campaign_render_limit"));
    await open(<CampaignPiecePage />);
    await generate();
    expect(getByRole(document.body, "alert").textContent).toBe("apiError_campaign_render_limit");
    expect(button("campaignGenerateCount 1")).toBeTruthy();
  });

  it("leaves someone without permission to render only the finished files", async () => {
    view.caps = new Set([CAPABILITIES.CAMPAIGNS_READ, CAPABILITIES.CAMPAIGNS_WRITE]);
    stored.renders = listOf(file(), file({ id: 12, status: "succeeded", assetId: 50 }));
    await open(<CampaignPiecePage />);
    noButton("campaignGenerateFiles");
    noButton(/^campaignCancelFile/);
    expect(button(/^campaignDownloadFile/)).toBeTruthy();
  });
});

describe("the preview of a piece (#1420)", () => {
  const frame = () => document.querySelector("iframe") as HTMLIFrameElement;
  const asked = () => draw.mock.calls.map(([path, body]) => ({ path, ...(body as object) }));
  const written = (headline: string) => text({ headline, sponsor: "Example Labs" }, { logo: 21 });
  beforeEach(() => {
    stored.piece = piece({ en: written("Hello") });
    stored.assets = listOf(image(21));
  });
  /** Opens the page with the clock held: only what the preview waits for moves it. */
  async function opened() {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    await open(<CampaignPiecePage />);
    // Its records first, then the drawing they ask for.
    await wait(1);
    await wait(1);
  }
  const wait = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
  const type = (name: string, value: string) =>
    act(async () => fireEvent.change(input(name), { target: { value } }));
  afterEach(() => vi.useRealTimers());

  it("draws what is being written once the author rests, and saves nothing", async () => {
    await opened();
    expect(asked()).toEqual([
      {
        path: "/api/campaigns/7/pieces/3/preview",
        language: "en",
        format: "square",
        variant: written("Hello"),
      },
    ]);
    expect(frame().srcdoc).toBe("<p>Drawn</p>");
    expect(frame().getAttribute("sandbox")).toBe("allow-same-origin");

    draw.mockResolvedValue({ html: "<p>Again</p>", stillAtSeconds: 4 });
    await type("campaignField_headline", "Hel");
    await wait(PREVIEW_PAUSE_MS - 1);
    await type("campaignField_headline", "Help");
    await wait(PREVIEW_PAUSE_MS - 1);
    expect(draw).toHaveBeenCalledTimes(1);
    shows("campaignPiecePreviewUpdating");
    await wait(1);
    expect(asked().slice(1)).toMatchObject([{ variant: written("Help") }]);
    expect(document.body.innerHTML).toContain("Again");
    hides("campaignPiecePreviewUpdating");
    expect(post).not.toHaveBeenCalled();
  });

  it("draws a piece with nothing written, and says that it shows an example", async () => {
    stored.piece = piece({ en: text({}) });
    await opened();
    expect(draw).toHaveBeenCalledTimes(1);
    expect(draw.mock.calls[0]?.[1]).toMatchObject({ variant: { fields: {}, images: {} } });
    shows("campaignPiecePreviewExample");
  });

  it("keeps the last drawing, without asking for another, while a text does not fit", async () => {
    await opened();
    await type("campaignField_headline", "x".repeat(43));
    await wait(PREVIEW_PAUSE_MS);
    shows("campaignPiecePreviewIncomplete");
    expect(frame().srcdoc).toBe("<p>Drawn</p>");
    expect(draw).toHaveBeenCalledTimes(1);
  });

  // Nobody tries a preview again until told to, so it must not promise what a file in the queue does.
  it.each([
    ["campaign_render_unavailable", "campaignPiecePreviewUnavailable"],
    ["campaign_render_failed", "couldNotPreviewCampaignPiece"],
  ])("says why there is none (%s) and asks again when told to", async (code, words) => {
    draw.mockRejectedValueOnce(refusal(code, {}, 503));
    await opened();
    shows(words);
    hides(`apiError_${code}`);
    expect(frame()).toBeNull();
    await act(async () => fireEvent.click(button("retry")));
    await wait(1);
    expect(frame().srcdoc).toBe("<p>Drawn</p>");
    hides(words);
  });
});

describe("logos from Empresas (#2207)", () => {
  const alfa = company(1, "Alfa");
  const beta = company(2, "Beta");
  const gamma = company(3, "Gamma");
  const udc = company(4, "UDC", { kind: "collaborator" });
  const label = (fields: Record<string, string> = {}) => ({ headline: "Thanks", ...fields });
  const box = (name: string | RegExp) =>
    getByRole(document.body, "checkbox", { name }) as HTMLButtonElement;
  const isTicked = (name: string | RegExp) => box(name).getAttribute("aria-checked") === "true";
  const sent = () => (lastPost()[1].content as CampaignPieceContent).en;
  const lastDrawn = () =>
    (draw.mock.calls.at(-1)?.[1] as { variant: { images: object; companies?: number[] } }).variant;
  const sponsorsPiece = (changes: object = {}) =>
    piece(
      { en: { ...text(label()), ...changes } },
      { templateId: "sponsors", template: sponsors.version },
    );

  beforeEach(() => {
    stored.companies = listOf<CampaignCompany>(alfa, beta, gamma, udc);
    post.mockImplementation((async (_path: string, body: { content: CampaignPieceContent }) => {
      const { templateId, version } = stored.piece;
      return piece(body.content, { templateId, template: version.template.version });
    }) as typeof api.post);
  });

  it("takes all the sponsors until one is left out, and all again when it comes back", async () => {
    stored.piece = sponsorsPiece();
    await open(<CampaignPiecePage />);
    expect(["Alfa", "Beta", "Gamma"].map(isTicked)).toEqual([true, true, true]);
    expect(queryByRole(document.body, "checkbox", { name: "UDC" })).toBeNull();
    hides("campaignImage_logo1");

    await choose("checkbox", "Beta");
    await save();
    expect(sent()).toEqual({ ...text(label()), companies: [1, 3] });
    await choose("checkbox", "Beta");
    expect(document.querySelector("[data-shortcut-save]")).not.toBeNull();
    await save();
    expect(sent()).toEqual(text(label()));
  });

  it("draws a piece with nothing uploaded, and an example when too few are left", async () => {
    stored.companies = listOf<CampaignCompany>(alfa, beta);
    stored.piece = sponsorsPiece();
    await open(<CampaignPiecePage />);
    await vi.waitFor(() => expect(draw).toHaveBeenCalledTimes(1));
    expect(lastDrawn()).toEqual(text(label()));
    await choose("checkbox", "Beta");
    await vi.waitFor(() => shows("campaignPiecePreviewExample"));
  });

  it("changes to uploaded logos and back without losing either", async () => {
    stored.piece = sponsorsPiece({ companies: [1, 3] });
    stored.assets = listOf(image(5));
    await open(<CampaignPiecePage />);
    await press("campaignLogosUploaded");
    expect(queryByRole(document.body, "checkbox")).toBeNull();
    await act(async () =>
      person.user.click(getAllByRole(document.body, "button", { name: "campaignChooseImage" })[0]),
    );
    await press("logo-5.png");
    await save();
    expect(sent()).toEqual({ ...text(label(), { logo1: 5 }), companies: [] });

    await press("campaignLogosFromCompanies");
    expect(["Alfa", "Beta", "Gamma"].map(isTicked)).toEqual([true, false, true]);
    await save();
    expect(sent()).toEqual({ ...text(label()), companies: [1, 3] });
    await press("campaignLogosUploaded");
    await save();
    expect(sent()).toEqual({ ...text(label(), { logo1: 5 }), companies: [] });
  });

  it("does not go back to Empresas by itself when the last upload is removed", async () => {
    stored.piece = sponsorsPiece({ images: { logo1: 5 } });
    stored.assets = listOf(image(5));
    await open(<CampaignPiecePage />);
    await press("remove");
    expect(queryByRole(document.body, "checkbox")).toBeNull();
    await save();
    expect(sent()).toEqual({ ...text(label()), companies: [] });
  });

  it("chooses the one company of a welcome, sponsor or collaborator", async () => {
    await open(<CampaignPiecePage />);
    await choose("combobox", /enterpriseLabel/);
    await choose("option", "UDC");
    await save();
    expect(sent()?.companies).toEqual([4]);
  });

  it("writes the name of the company and a headline in every language, over nobody's words", async () => {
    stored.piece = piece({
      es: text({ headline: "Hola", sponsor: "" }),
      en: text({}),
      gl: { ...text({ headline: "Ola", sponsor: "Os de Beta" }), companies: [2] },
    });
    await open(<CampaignPiecePage />);
    await choose("combobox", /enterpriseLabel/);
    await choose("option", "Alfa");
    await choose("combobox", /enterpriseLabel/);
    await choose("option", "Gamma");
    await save();
    expect(lastPost()[1].content).toEqual({
      es: { ...text({ headline: "Hola", sponsor: "Gamma" }), companies: [3] },
      en: { ...text({ headline: "New sponsor!", sponsor: "Gamma" }), companies: [3] },
      gl: { ...text({ headline: "Ola", sponsor: "Os de Beta" }), companies: [2] },
    });
  });

  it("offers a hidden company, and never takes one by itself (H45)", async () => {
    stored.companies = listOf<CampaignCompany>(alfa, beta, { ...gamma, isPublic: false });
    stored.piece = sponsorsPiece();
    await open(<CampaignPiecePage />);
    expect(isTicked("Alfa")).toBe(true);
    expect(isTicked(/^Gamma.*campaignCompanyHidden/)).toBe(false);
    await choose("checkbox", /^Gamma/);
    await save();
    expect(sent()?.companies).toEqual([1, 2, 3]);
    await choose("checkbox", /^Gamma/);
    await save();
    expect(sent()).toEqual(text(label()));
  });

  it("offers no upload when the template only takes them from Empresas", async () => {
    stored.piece = piece(
      { en: text({ headline: "Hello" }) },
      { templateId: "announcement", template: announcement.version },
    );
    await open(<CampaignPiecePage />);
    expect(isTicked("UDC")).toBe(true);
    noButton("campaignLogosUploaded");
  });

  it("says who has no logo, and who was chosen and is no longer visible", async () => {
    stored.companies = listOf<CampaignCompany>(alfa, company(2, "Beta", { logoUrl: null }));
    stored.piece = sponsorsPiece({ companies: [1, 2, 9] });
    await open(<CampaignPiecePage />);
    expect(isTicked(/^Beta.*campaignCompanyNoLogo/)).toBe(true);
    shows("campaignCompaniesGone 1");
    await choose("checkbox", /^Beta/);
    await save();
    expect(sent()?.companies).toEqual([1, 9]);
  });

  it("asks for the companies that are missing where they are chosen", async () => {
    stored.piece = sponsorsPiece({ companies: [1] });
    post.mockRejectedValue(
      refusal("campaign_render_invalid", {
        problems: [{ language: "en", part: "image", name: "logo2", reason: "missing" }],
      }),
    );
    await open(<CampaignPiecePage />);
    await press("campaignGenerateFiles");
    await choose("checkbox", /campaignFormat_square/);
    await press(/campaignGenerateCount/);
    shows("campaignCompaniesLeast 2");
    await vi.waitFor(() => expect(document.activeElement?.tagName).toBe("FIELDSET"));
    await choose("checkbox", "Beta");
    hides("campaignCompaniesLeast 2");
  });

  it("leads who can to the logo that stops the drawing, and draws again when told to", async () => {
    view.caps.add(CAPABILITIES.SPONSORS_MANAGE);
    stored.piece = sponsorsPiece();
    const companies = [{ id: 2, name: "Beta", reason: "missing" }];
    draw.mockRejectedValueOnce(refusal("campaign_company_logo", { companies }));
    await open(<CampaignPiecePage />);
    await vi.waitFor(() => shows("campaignCompanyLogo Beta"));
    const link = getByRole(document.body, "link", { name: /^campaignOpenCompanies/ });
    expect(link.getAttribute("href")).toBe("/enterprises/2");
    await press("retry");
    await vi.waitFor(() => hides("campaignCompanyLogo Beta"));
    expect(document.querySelector("iframe")?.srcdoc).toBe("<p>Drawn</p>");
  });

  it("tells a reader which companies a piece takes", async () => {
    view.caps = new Set([CAPABILITIES.CAMPAIGNS_READ]);
    stored.piece = sponsorsPiece({ companies: [3, 1] });
    await open(<CampaignPiecePage />);
    shows("Alfa, Gamma");
  });

  it("says when the companies could not be read, and reads them again", async () => {
    stored.piece = sponsorsPiece();
    const read = get.getMockImplementation() as typeof api.get;
    let isDown = true;
    get.mockImplementation(((path: string, options?: object) =>
      isDown && path === "/api/campaigns/companies"
        ? Promise.reject(new ApiError(503, "down", "raw"))
        : read(path, options)) as typeof api.get);
    await open(<CampaignPiecePage />);
    expect(queryByRole(document.body, "checkbox")).toBeNull();
    isDown = false;
    await press("retry");
    expect(isTicked("Alfa")).toBe(true);
  });
});
