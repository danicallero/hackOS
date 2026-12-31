import { CAMPAIGN_TEMPLATES } from "@hackos/shared/campaign-templates";
import type {
  CampaignDeliveryDetail,
  CampaignPieceDetail,
  CampaignRender,
} from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { getByRole } from "@testing-library/dom";
import { act, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { postFileShape } from "@/lib/campaign-posts";
import { toast } from "@/lib/toast";
import { campaign, delivery, image, listOf, refusal } from "../deliveries/delivery-test-data";
import { setupEditorPage } from "../editor-test-kit";
import CampaignPiecePage from "./[pieceId]/page";
import { FILE_LOOK_MS } from "./[pieceId]/use-in-post";

const view = vi.hoisted(() => ({ caps: new Set<string>(), push: vi.fn() }));

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
  apiFile: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: view.push, replace: vi.fn() }),
  useParams: () => ({ id: "7", pieceId: "3" }),
  usePathname: () => "/campaigns/7",
  useSearchParams: () => new URLSearchParams("post=5"),
}));
vi.mock("next/link", () => import("@/test/next-link-mock"));
vi.mock("@/lib/session", () => ({ useCan: (capability: string) => view.caps.has(capability) }));
vi.mock("@/lib/use-event-source", () => ({
  useEventSource: () => ({ connected: true, hasConnected: true }),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() } }));
vi.mock("@/lib/i18n", () => import("@/test/i18n-keys-mock"));

const at = "2026-12-01T10:00:00.000Z";
const template = { id: "announcement", version: CAMPAIGN_TEMPLATES.announcement.version };
const design = (number = 1): CampaignPieceDetail => ({
  ...{ id: 3, campaignId: 7, name: "Teaser", templateId: template.id, status: "active" },
  ...{ latestVersion: number, languages: ["gl"], createdAt: at, updatedAt: at },
  version: {
    ...{ number, template, languages: ["gl"], author: null, createdAt: at, missing: {} },
    content: { gl: { fields: { headline: "Ola" }, images: {} } },
  },
});
const render = (changes: Partial<CampaignRender> = {}): CampaignRender => ({
  ...{ id: 11, campaignId: 7, pieceId: 3, version: 1, template, language: "gl" },
  ...{ format: "instagram-post", output: "png", status: "succeeded", progress: 100 },
  ...{ error: null, assetId: 21, author: null },
  ...{ createdAt: at, startedAt: at, finishedAt: at },
  ...changes,
});
const social = (changes: Partial<CampaignDeliveryDetail> = {}): CampaignDeliveryDetail => ({
  ...delivery(undefined, { kind: "social", name: "Teaser post", publication: null }),
  ...{ email: undefined, audience: undefined },
  post: {
    channel: { id: "ig", network: "instagram", name: "Example" },
    ...{ placement: "feed", language: "gl", text: "Portas abertas" },
  },
  ...changes,
});

const stored = { post: social(), renders: listOf<CampaignRender>() };
const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const patch = vi.mocked(api.patch);
const kit = setupEditorPage();
const { press, noButton, write } = kit;
const open = (page: ReactNode = <CampaignPiecePage />) => kit.render(page);
const asked = (end: string) => post.mock.calls.filter(([path]) => path.endsWith(end));

beforeEach(() => {
  const { CAMPAIGNS_READ, CAMPAIGNS_WRITE, CAMPAIGNS_RENDER } = CAPABILITIES;
  view.caps = new Set([CAMPAIGNS_READ, CAMPAIGNS_WRITE, CAMPAIGNS_RENDER]);
  Object.assign(stored, { post: social(), renders: listOf() });
  get.mockImplementation((async (path: string) => {
    if (path.endsWith("/pieces/3")) return design();
    if (path.endsWith("/deliveries/5")) return stored.post;
    if (path.endsWith("/renders")) return stored.renders;
    return path.endsWith("/campaigns/7") ? campaign() : listOf();
  }) as typeof api.get);
  post.mockImplementation((async (path: string) => {
    if (path.endsWith("/preview")) return { html: "<p>Drawn</p>", stillAtSeconds: 4 };
    return path.endsWith("/renders") ? { items: [render()] } : design(2);
  }) as typeof api.post);
  patch.mockResolvedValue(social({ revision: 4 }));
});

describe("using a design in the post that asked for it (H55, #1420)", () => {
  it("saves it, makes the file the network needs, and goes back with it in the post", async () => {
    stored.post = social({ items: [{ asset: image(20), source: null, altText: "A door" }] });
    await open();
    await write("campaignField_headline", "Portas");
    await press("campaignDesignForPost");
    expect(asked("/versions")).toHaveLength(1);
    expect(asked("/versions/2/renders")[0][1]).toEqual({
      ...{ languages: ["gl"], formats: ["instagram-post"], outputs: ["png"] },
    });
    expect(patch).toHaveBeenCalledWith("/api/campaigns/7/deliveries/5", {
      basedOn: 3,
      items: [{ assetId: 20, altText: "A door" }, { assetId: 21 }],
    });
    expect(view.push).toHaveBeenCalledWith("/campaigns/7/deliveries/5");
  });

  it("waits for the file, and adds nothing if it fails", async () => {
    post.mockImplementation((async (path: string) =>
      path.endsWith("/renders")
        ? { items: [render({ status: "queued", assetId: null })] }
        : { html: "", stillAtSeconds: 0 }) as typeof api.post);
    await open();
    await press("campaignDesignForPost");
    expect(kit.button("campaignDesignPreparing").getAttribute("aria-busy")).toBe("true");
    stored.renders = listOf(render({ status: "failed", assetId: null }));
    await act(async () => {
      await vi.waitFor(() => expect(toast.error).toHaveBeenCalled(), {
        timeout: 3 * FILE_LOOK_MS,
      });
    });
    expect(patch).not.toHaveBeenCalled();
    expect(view.push).not.toHaveBeenCalled();
    expect(kit.button("campaignDesignForPost").getAttribute("aria-busy")).not.toBe("true");
  });

  it("stays on the design when it cannot be saved", async () => {
    await open();
    await write("campaignField_headline", "Portas");
    post.mockRejectedValue(refusal("campaign_piece_changed"));
    await press("campaignDesignForPost");
    expect(asked("/renders")).toHaveLength(0);
    expect(view.push).not.toHaveBeenCalled();
  });

  it("goes back to the post, and does not change one that is approved", async () => {
    stored.post = social({ status: "approved" });
    await open();
    noButton("campaignDesignForPost");
    const back = getByRole(document.body, "link", { name: /Teaser post/ });
    expect(back.getAttribute("href")).toBe("/campaigns/7/deliveries/5");
  });

  it("makes a video for a reel and a tall image for a story", () => {
    const of = (placement: "reel" | "story") => {
      const { post: content } = social();
      return postFileShape(content && { ...content, placement });
    };
    expect(of("reel")).toEqual({ format: "story", output: "mp4" });
    expect(of("story")).toEqual({ format: "story", output: "png" });
  });
});
