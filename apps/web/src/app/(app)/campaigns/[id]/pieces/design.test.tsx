import { emptyDesign, starterDesign } from "@hackos/shared/campaign-design";
import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import type { CampaignPieceDetail } from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { fireEvent } from "@testing-library/dom";
import { act } from "react";
import { beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { ApiError, api } from "@/lib/api";
import { CreateDesignPanel } from "../../create-design-panel";
import { setupEditorPage } from "../editor-test-kit";
import CampaignPiecePage from "./[pieceId]/page";

const view = vi.hoisted(() => ({
  caps: new Set<string>(),
  push: vi.fn(),
  post: vi.fn(),
  draw: vi.fn(),
  isWide: true,
}));

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: {
    get: vi.fn(),
    post: (path: string, ...rest: unknown[]) =>
      (path.endsWith("/preview") ? view.draw : view.post)(path, ...rest),
    patch: vi.fn(),
  },
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: view.push, replace: vi.fn() }),
  useParams: () => ({ id: "7", pieceId: "3" }),
  usePathname: () => "/campaigns/7",
  useSearchParams: () => new URLSearchParams("view=pieces"),
}));
vi.mock("next/link", () => import("@/test/next-link-mock"));
vi.mock("@/lib/session", () => ({ useCan: (capability: string) => view.caps.has(capability) }));
vi.mock("@/lib/use-event-source", () => import("@/test/event-source-mock"));
vi.mock("@/lib/toast", () => import("@/test/toast-mock"));
vi.mock("@/lib/i18n", () => import("@/test/i18n-keys-mock"));
vi.mock("@/hooks/use-media-query", () => ({ useMediaQuery: () => view.isWide }));

const at = "2026-12-01T10:00:00.000Z";
const design = starterDesign([]);
const content = { en: { fields: { text1: "Three days left" }, images: {} } };
const piece = (changes: Partial<CampaignPieceDetail["version"]> = {}): CampaignPieceDetail => ({
  ...{ id: 3, campaignId: 7, name: "Countdown", templateId: "design", status: "active" },
  ...{ latestVersion: 1, languages: ["en"], createdAt: at, updatedAt: at },
  version: {
    ...{ number: 1, template: { id: "design", version: 1 }, languages: ["en"], author: null },
    ...{ createdAt: at, content, design, missing: {}, ...changes },
  },
});
const post: Mock<typeof api.post> = view.post;
const stored = { piece: piece() };
const kit = setupEditorPage();
const { press, choose, save, shows, input, open } = { ...kit, open: kit.render };
const lastPost = () => post.mock.calls.at(-1) as [string, Record<string, never>];

const layer = (id: string) =>
  document.querySelector<HTMLElement>(`[data-canvas-layer="${id}"]`) as HTMLElement;
/** Half its size, so a pixel of the screen is two of the piece. */
const drag = (node: Element, x: number, y: number, ending: "pointerUp" | "Escape" = "pointerUp") =>
  act(async () => {
    // jsdom has no PointerEvent, and without one the button is lost.
    fireEvent(node, new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    // Ctrl, so no line pulls it.
    fireEvent(window, new MouseEvent("pointermove", { clientX: x, clientY: y, ctrlKey: true }));
    if (ending === "Escape") fireEvent.keyDown(window, { key: "Escape" });
    fireEvent(window, new MouseEvent("pointerup"));
  });
const place = () =>
  ["Left", "Top", "Width", "Height"].map((side) => input(`campaignDesign${side}`).value);
const key = (node: Element, name: string, more: object = {}) =>
  act(async () => void fireEvent.keyDown(node, { key: name, ...more }));

beforeEach(() => {
  Object.assign(view, { isWide: true });
  view.caps = new Set([
    ...[CAPABILITIES.CAMPAIGNS_READ, CAPABILITIES.CAMPAIGNS_WRITE, CAPABILITIES.CAMPAIGNS_RENDER],
  ]);
  stored.piece = piece();
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(540);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(675);
  view.draw.mockResolvedValue({ html: "<p>Drawn</p>", stillAtSeconds: 4 });
  vi.mocked(api.get).mockImplementation((async (path: string) => {
    if (path === "/api/campaigns/brand") {
      return { files: [{ slot: "logos.horizontal-navy", sha256: "a" }], colors: {} };
    }
    if (path.endsWith("/start")) {
      const subjects = ["Opening", "Soldering"].map((title) => ({
        ...{ id: title, label: title, fields: { title } },
      }));
      return { fields: { place: "Hall" }, subjects };
    }
    if (path === "/api/campaigns/pieces") {
      const campaign = { id: 9, name: "Social kit" };
      return { items: [{ ...piece(), id: 5, name: "Speaker", campaign }], total: 1 };
    }
    if (/\/(pieces|renders|assets|deliveries)$/.test(path)) return { items: [], total: 0 };
    if (path.endsWith("/pieces/3")) return stored.piece;
    return {
      ...{ id: 7, name: "Launch", objective: null, isTemplate: false, status: "active" },
      ...{ createdAt: at, updatedAt: at },
    };
  }) as typeof api.get);
});

describe("starting a piece somebody lays out (H55, #1420)", () => {
  const launch = {
    id: 5,
    name: "Launch",
    language: "en",
    plannedOn: "2026-12-04",
    format: "instagram-post",
  } as const;
  const openPanel = async () => {
    post.mockResolvedValue(piece());
    await open(<CreateDesignPanel campaignId={7} post={launch} open onOpenChange={() => {}} />);
  };

  it("has the name of its post as the headline and the logo the edition has", async () => {
    await openPanel();
    await press("create");
    expect(post.mock.calls).toEqual([
      [
        "/api/campaigns/7/pieces",
        {
          name: "Launch",
          template: { id: "design", version: 1 },
          content: { en: { fields: { text1: "Launch" }, images: {} } },
          design: starterDesign(["logos.horizontal-navy"]),
        },
      ],
    ]);
  });

  it("copies one kept in a template", async () => {
    await openPanel();
    await choose("radio", "Speaker");
    await press("create");
    expect(lastPost()[1]).toEqual({ name: "Launch", copyFrom: { campaignId: 9, pieceId: 5 } });
  });

  it("is created with what its preview showed, about what was chosen", async () => {
    await openPanel();
    await choose("radio", "campaignTemplate_activity");
    expect(api.get).toHaveBeenCalledWith(
      "/api/campaigns/templates/activity/start",
      expect.objectContaining({ query: { language: "en", day: "2026-12-04" } }),
    );
    await choose("combobox", "campaignDesignAbout");
    await choose("option", "Soldering");
    const fields = { place: "Hall", title: "Soldering" };
    expect(view.draw).toHaveBeenLastCalledWith(
      "/api/campaigns/templates/activity/preview",
      { language: "en", format: "instagram-post", fields },
      expect.anything(),
    );
    await press("create");
    expect(lastPost()[1]).toMatchObject({
      template: { id: "activity" },
      content: { en: { fields, images: {} } },
    });
  });

  it("chooses from a list that leaves the preview in sight on a phone", async () => {
    view.isWide = false;
    await openPanel();
    await choose("combobox", "campaignStartFrom");
    await choose("option", "campaignTemplate_activity");
    await press("create");
    expect(lastPost()[1]).toMatchObject({
      content: { en: { fields: { place: "Hall", title: "Opening" }, images: {} } },
    });
  });

  it("offers every template made for a campaign once", async () => {
    await openPanel();
    const offered = [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map(
      ({ value }) => value,
    );
    const internal = ["brand-sheet", "sample"];
    const made = Object.keys(CAMPAIGN_TEMPLATES).filter((id) => !internal.includes(id));
    expect(offered.filter((id) => id !== "5").toSorted()).toEqual(made.toSorted());
  });

  it("says why it cannot be seen, and can be created all the same", async () => {
    view.draw.mockRejectedValue(new ApiError(503, "campaign_render_not_configured", ""));
    await openPanel();
    expect(document.querySelector('[role="alert"]')).toBeTruthy();
    await press("create");
    expect(post).toHaveBeenCalledTimes(1);
  });
});

describe("the canvas of a piece (H55, #1420)", () => {
  it("moves a layer with one drag, one undo and one redo", async () => {
    await open(<CampaignPiecePage />);
    await drag(layer("text1"), 30, 20);
    expect(place()).toEqual(["140", "120", "920", "380"]);
    await press("undo");
    expect(place()).toEqual(["80", "80", "920", "380"]);
    await press("campaignDesignRedo");
    post.mockResolvedValue(piece({ number: 2 }));
    await save();
    const { design: saved } = lastPost()[1] as unknown as { design: typeof design };
    expect(saved.layers[1]?.box).toEqual({ left: 140, top: 120, width: 920, height: 380 });
    expect(saved.placements).toEqual({});
  });

  it("changes nothing when the drag is canceled", async () => {
    await open(<CampaignPiecePage />);
    await drag(layer("text1"), 30, 20, "Escape");
    expect(place()).toEqual(["80", "80", "920", "380"]);
    expect(kit.button("undo").hasAttribute("disabled")).toBe(true);
  });

  it("keeps the proportions of a drawing, and not those of a text", async () => {
    await open(<CampaignPiecePage />);
    const handle = () => document.querySelector('[data-handle="1 0"]') as Element;
    await act(async () => layer("text1").focus());
    await drag(handle(), -50, 0);
    expect(place()).toEqual(["80", "80", "820", "380"]);
    await act(async () => layer("brand1").focus());
    await drag(handle(), -87, 0);
    const [width, height] = place().slice(2).map(Number);
    expect(width).toBe(696);
    expect(width / height).toBeCloseTo(870 / 667, 1);
  });

  it("does the same from the keyboard: arrows, sizes, order and delete", async () => {
    await open(<CampaignPiecePage />);
    await act(async () => layer("text1").focus());
    await key(layer("text1"), "ArrowRight");
    await key(layer("text1"), "ArrowRight");
    await key(layer("text1"), "ArrowDown", { shiftKey: true });
    expect(place().slice(0, 2)).toEqual(["82", "90"]);
    await press("undo");
    expect(place().slice(0, 2)).toEqual(["80", "80"]);
    await kit.write("campaignDesignWidth", "500{Enter}");
    expect(place()[2]).toBe("500");
    await key(layer("text1"), "Delete");
    expect(layer("text1")).toBeNull();
    expect(document.activeElement?.hasAttribute("data-design-canvas")).toBe(true);
    await key(window as unknown as Element, "z", { ctrlKey: true });
    expect(layer("text1").getAttribute("aria-label")).toBe("Three days left");
  });

  it("leaves a locked layer to the list, where it can be unlocked", async () => {
    await open(<CampaignPiecePage />);
    await act(async () => layer("text1").focus());
    await choose("combobox", "campaignDesignLock");
    await choose("option", "campaignDesignLock_all");
    expect(layer("text1")).toBeNull();
    expect(input("campaignDesignLeft").disabled).toBe(true);
    expect(kit.button("deleteAction").hasAttribute("disabled")).toBe(true);
    // Its words are what a piece of a template is for.
    expect(input("campaignDesignTextNumber 1").readOnly).toBe(false);
  });

  it("places a layer in another format without touching the design, and back", async () => {
    await open(<CampaignPiecePage />);
    await choose("combobox", "campaignPiecePreviewFormat");
    await choose("option", "campaignFormat_story");
    await act(async () => layer("text1").focus());
    const automatic = place();
    await key(layer("text1"), "ArrowRight");
    post.mockResolvedValue(piece({ number: 2 }));
    await save();
    const { design: saved } = lastPost()[1] as unknown as { design: typeof design };
    expect(saved.layers).toEqual(design.layers);
    expect(Object.keys(saved.placements.story ?? {})).toEqual(["text1"]);
    await press("campaignDesignAutomaticPlace");
    expect(place()).toEqual(automatic);
  });

  it("goes on in the words of a new text", async () => {
    stored.piece = piece({ design: emptyDesign(), content: { en: { fields: {}, images: {} } } });
    await open(<CampaignPiecePage />);
    shows("campaignDesignNoLayers");
    await press("campaignDesignTextLayer");
    expect(document.activeElement?.id).toBe("piece-en-field-text1");
  });

  it("takes to the layer with the problem that stops a file", async () => {
    await open(<CampaignPiecePage />);
    const problems = [{ language: "en", part: "field", name: "text1", reason: "missing" }];
    const code = { code: "campaign_render_invalid", problems };
    post.mockRejectedValue(new ApiError(400, "bad_request", "raw", code));
    await press("campaignGenerateFiles");
    await choose("checkbox", /campaignFormat_square/);
    await press("campaignGenerateCount 1");
    shows("campaignProblem_missing 0");
  });
});

describe("a piece laid out by hand where it cannot be (H55, #1420)", () => {
  it("shows it and changes its texts on a phone", async () => {
    view.isWide = false;
    await open(<CampaignPiecePage />);
    expect(layer("text1")).toBeNull();
    kit.noButton("campaignDesignShape");
    await kit.write("campaignDesignTextNumber 1", "Two");
    expect(kit.dom.container.querySelector("[data-design-canvas]")).not.toBeNull();
    expect(input("campaignDesignTextNumber 1").value).toBe("Two");
  });

  it("offers nothing to change to someone who only reads", async () => {
    view.caps = new Set([CAPABILITIES.CAMPAIGNS_READ]);
    await open(<CampaignPiecePage />);
    expect(layer("text1")).toBeNull();
    kit.noButton("undo");
    kit.noButton("campaignDesignTextLayer");
  });
});
