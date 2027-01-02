import type {
  CampaignAsset,
  CampaignChannel,
  CampaignChannelList,
  CampaignCompany,
  CampaignCompanyReview,
  CampaignDeliveryDetail,
  CampaignMention,
  CampaignPublication,
  DiscordPerson,
} from "@hackos/shared/campaigns";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import { getByRole, queryByRole } from "@testing-library/dom";
import { act } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, apiUpload } from "@/lib/api";
import { setupEditorPage } from "../editor-test-kit";
import CampaignDeliveryPage from "./[deliveryId]/page";
import { ACCEPTED_LOOK_MS, PUBLISHING_LOOK_MS } from "./[deliveryId]/use-publication-watch";
import { SCHEDULE_LOOK_MS } from "./[deliveryId]/use-schedule-watch";
import { campaign, delivery, image, listOf, refusal } from "./delivery-test-data";

const view = vi.hoisted(() => ({ caps: new Set<string>(), router: { push: vi.fn() } }));

vi.mock("@/lib/i18n", () => import("@/test/i18n-keys-mock"));
vi.mock("next/link", () => import("@/test/next-link-mock"));
vi.mock("next/navigation", () => ({
  usePathname: () => "/campaigns/7",
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({ id: "7", deliveryId: "5" }),
  useRouter: () => view.router,
}));
vi.mock("@/lib/session", () => ({ useCan: (capability: string) => view.caps.has(capability) }));
vi.mock("@/hooks/use-media-query", () => ({ useMediaQuery: () => true }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  apiUpload: vi.fn(),
  apiFile: vi.fn(),
}));

const { CAMPAIGNS_READ, CAMPAIGNS_WRITE, CAMPAIGNS_APPROVE, CAMPAIGNS_SEND, CAMPAIGNS_RENDER } =
  CAPABILITIES;

const LINKEDIN = { id: "li", network: "linkedin", name: "Example" } as const;
const INSTAGRAM = { id: "ig", network: "instagram", name: "Example" } as const;
const X = { id: "x", network: "x", name: "Example" } as const;
const DISCORD = { id: "300", network: "discord", name: "#news" } as const;
const connected = (channel: Pick<CampaignChannel, "id" | "network" | "name">): CampaignChannel => ({
  ...channel,
  status: "connected",
});

const file = (id: number, changes: Partial<CampaignAsset> = {}) =>
  image(id, { sizeBytes: 1000, width: 1080, height: 1080, durationMs: null, ...changes });

const social = (changes: Partial<CampaignDeliveryDetail> = {}): CampaignDeliveryDetail => ({
  ...delivery(undefined, { kind: "social", name: "Teaser", publication: null }),
  email: undefined,
  audience: undefined,
  post: { channel: LINKEDIN, placement: "feed", language: "en", text: "Doors open" },
  ...changes,
});
const approvedPost = (changes: Partial<CampaignDeliveryDetail> = {}) =>
  social({
    status: "approved",
    revision: 4,
    approval: {
      by: { name: "Noa", surname: "Lago" },
      at: "2026-12-01T10:00:00.000Z",
      unpublishedResult: false,
      hiddenCompany: false,
    },
    ...changes,
  });
const attempt = (changes: Partial<CampaignPublication> = {}): CampaignPublication => ({
  id: 9,
  deliveryId: 5,
  revision: 4,
  status: "publishing",
  schedule: null,
  error: null,
  providerReason: null,
  risk: null,
  providerPostId: null,
  url: null,
  content: null,
  author: { name: "Noa", surname: "Lago" },
  createdAt: "2026-12-01T10:00:00.000Z",
  sentAt: null,
  finishedAt: null,
  correction: null,
  ...changes,
});
const tomorrow = () => new Date(Date.now() + 86_400_000).toISOString();

const stored = {
  campaign: campaign(),
  delivery: social(),
  deliveries: listOf<CampaignDeliveryDetail>(),
  people: { items: [] as DiscordPerson[] },
  companies: { items: [] as CampaignCompany[] },
  accounts: { items: [] } as { items: CampaignMention[] } | ApiError,
  assets: listOf<CampaignAsset>(),
  channels: { items: [], unavailable: [] } as CampaignChannelList | ApiError,
};
const get = vi.mocked(api.get);
const post = vi.mocked(api.post);
const patch = vi.mocked(api.patch);
const kit = setupEditorPage();
const { button, input, render, noButton, press, choose, shows, hides, save, write } = kit;
let answerPost: (path: string) => unknown;

function answer(path: string): unknown {
  if (path.endsWith("/start")) return { fields: { place: "Hall" }, subjects: [] };
  if (path.endsWith("/campaigns/brand")) return { files: [], colors: {} };
  if (path.endsWith("/channels")) return stored.channels;
  if (path.endsWith("/discord/people")) return stored.people;
  if (path.endsWith("/campaigns/accounts")) return stored.accounts;
  if (path.endsWith("/campaigns/companies")) return stored.companies;
  if (path.endsWith("/pieces")) return listOf();
  if (path.endsWith("/deliveries")) return stored.deliveries;
  if (path.endsWith("/deliveries/5")) return stored.delivery;
  if (path.endsWith("/assets")) return stored.assets;
  return stored.campaign;
}

const open = (element = <CampaignDeliveryPage />) => render(element);
const reads = () => get.mock.calls.filter(([path]) => path.endsWith("/deliveries/5")).length;
const dialog = () => getByRole(document.body, "dialog");
const pressInDialog = (name: string | RegExp) =>
  act(async () => kit.person.user.click(getByRole(dialog(), "button", { name })));

async function pickChannel(name: string) {
  await choose("combobox", /campaignPostChannel/);
  await choose("option", name);
}

beforeEach(() => {
  view.caps = new Set([CAMPAIGNS_READ, CAMPAIGNS_WRITE, CAMPAIGNS_APPROVE, CAMPAIGNS_SEND]);
  Object.assign(stored, {
    campaign: campaign(),
    delivery: social(),
    deliveries: listOf(),
    assets: listOf(),
    accounts: { items: [] },
    companies: { items: [] },
    channels: { items: [LINKEDIN, INSTAGRAM, X].map(connected), unavailable: [] },
  });
  get.mockImplementation(async (path: string) => {
    const value = answer(path);
    if (value instanceof ApiError) throw value;
    return value;
  });
  patch.mockImplementation(async (_path, body) => {
    const { post: sent } = body as {
      post?: { channelId: string; thread?: { title: string; tagIds: string[] } };
    };
    const all = [LINKEDIN, INSTAGRAM, X, DISCORD];
    const thread = sent?.thread && {
      title: sent.thread.title,
      tags: sent.thread.tagIds.map((id) => ({ id, name: "Tag" })),
    };
    const channel = all.find(({ id }) => id === sent?.channelId) ?? LINKEDIN;
    return {
      ...stored.delivery,
      revision: stored.delivery.revision + 1,
      ...(sent && { post: { ...sent, channel, thread } }),
    };
  });
  answerPost = () => stored.delivery;
  post.mockImplementation(async (path: string) => {
    const value = answerPost(path);
    if (value instanceof ApiError) throw value;
    return value;
  });
});

describe("writing a social post (#1420)", () => {
  it("asks for the account first and then offers what that network has", async () => {
    stored.delivery = social({
      post: undefined,
      problems: [{ assetId: null, reason: "channel_not_chosen" }],
    });
    await open();
    expect(queryByRole(document.body, "textbox", { name: "campaignEmailBody" })).toBeNull();
    shows("campaignPostChannelFirst");
    await pickChannel("Instagram: Example");
    expect(getByRole(document.body, "combobox", { name: "campaignPostPlacement" })).toBeTruthy();
    await write("campaignEmailBody", "We are open");
    shows("campaignDeliveryProblem_file_missing");
    await pickChannel("LinkedIn: Example");
    expect(queryByRole(document.body, "combobox", { name: "campaignPostPlacement" })).toBeNull();
    await save();
    expect(patch).toHaveBeenCalledWith("/api/campaigns/7/deliveries/5", {
      basedOn: 3,
      post: { channelId: "li", placement: "feed", language: "en", text: "We are open" },
    });
  });

  it("keeps the other accounts when a service fails, and says which networks are missing", async () => {
    stored.channels = {
      items: [connected(LINKEDIN), { ...DISCORD, status: "needs_reconnection" }],
      unavailable: [{ networks: ["instagram", "x"], code: "social_provider_unavailable" }],
    };
    await open();
    shows("Instagram, X: apiError_social_provider_unavailable");
    await choose("combobox", /campaignPostChannel/);
    expect(
      getByRole(document.body, "option", { name: /campaignPostChannelNoPermission/ }),
    ).toBeTruthy();
  });

  it("counts the text as the network does, and keeps it when the account changes", async () => {
    stored.delivery = social({
      post: { channel: X, placement: "feed", language: "en", text: "https://demo.example.com/a" },
    });
    await open();
    shows("campaignPieceTextLength 23 280");
    await pickChannel("LinkedIn: Example");
    expect(input("campaignEmailBody").value).toBe("https://demo.example.com/a");
    shows("campaignPieceTextLength 26 3000");
  });

  it("says what the network refuses while writing", async () => {
    stored.delivery = social({
      post: { channel: X, placement: "feed", language: "en", text: "a".repeat(281) },
    });
    await open();
    shows("campaignDeliveryProblem_text_too_long");
    shows("campaignPostApproveFixFirst");
    expect((button("campaignPostApprove") as HTMLButtonElement).disabled).toBe(true);
  });

  it("adds, describes, orders and removes files, and saves only them", async () => {
    stored.delivery = social({ items: [{ asset: file(21), source: null }] });
    stored.assets = listOf(file(21), file(22));
    await open();
    await press("campaignPostAddFiles");
    await press("poster-22.png");
    await write("campaignPostAltText poster-22.png", "Two people");
    await press("rowActionsAria poster-22.png");
    await choose("menuitem", "moveUp");
    await save();
    expect(patch).toHaveBeenCalledWith("/api/campaigns/7/deliveries/5", {
      basedOn: 3,
      items: [{ assetId: 22, altText: "Two people" }, { assetId: 21 }],
    });
    await press("rowActionsAria poster-21.png");
    await choose("menuitem", "remove");
    expect(
      queryByRole(document.body, "button", { name: "rowActionsAria poster-21.png" }),
    ).toBeNull();
  });

  it("saves what is written and starts a design for it, in its language", async () => {
    view.caps.add(CAMPAIGNS_RENDER);
    stored.delivery = social({
      post: { channel: LINKEDIN, placement: "feed", language: "gl", text: "Doors open" },
    });
    await open();
    await write("campaignEmailBody", "We are open");
    await press("campaignPostAddFiles");
    await press("createCampaignPiece");
    expect(patch).toHaveBeenCalledTimes(1);
    await choose("radio", "campaignTemplate_announcement");
    answerPost = () => ({ id: 3, campaignId: 7, latestVersion: 1 });
    await pressInDialog("create");
    expect(post).toHaveBeenLastCalledWith(
      "/api/campaigns/7/pieces",
      expect.objectContaining({
        name: "Teaser",
        content: { gl: { fields: { place: "Hall" }, images: {} } },
      }),
    );
    expect(view.router.push).toHaveBeenCalledWith("/campaigns/7/pieces/3?post=5");
  });

  it("does not start a design when what is written could not be saved", async () => {
    view.caps.add(CAMPAIGNS_RENDER);
    await open();
    await write("campaignEmailBody", "We are open");
    patch.mockRejectedValueOnce(refusal("campaign_archived"));
    await press("campaignPostAddFiles");
    await press("createCampaignPiece");
    expect(queryByRole(document.body, "dialog")).toBeNull();
  });

  it("puts what is uploaded there into the post", async () => {
    vi.mocked(apiUpload).mockResolvedValue(file(31));
    await open();
    await press("campaignPostAddFiles");
    const chooser = document.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () =>
      kit.person.user.upload(chooser, new File(["x"], "a.png", { type: "image/png" })),
    );
    await save();
    expect(patch.mock.calls.at(-1)?.[1]).toMatchObject({ items: [{ assetId: 31 }] });
  });

  it("does not offer to design to whoever cannot make the file", async () => {
    await open();
    await press("campaignPostAddFiles");
    noButton("createCampaignPiece");
  });

  it("asks for the title and the tags in a forum, and saves them", async () => {
    const talk = { id: "501", name: "Talk" };
    const forum = {
      ...connected({ ...DISCORD, name: "#talks" }),
      forum: { tags: [talk], needsTag: true },
    };
    stored.channels = { items: [LINKEDIN].map(connected).concat(forum), unavailable: [] };
    await open();
    await pickChannel("Discord: #talks");
    await shows("campaignDeliveryProblem_title_missing");
    await write("campaignPostTitle", "First steps");
    await hides("campaignDeliveryProblem_title_missing");
    await choose("combobox", /campaignPostTags/);
    await choose("option", "Talk");
    await kit.person.user.keyboard("{Escape}");
    await save();
    expect(patch).toHaveBeenLastCalledWith("/api/campaigns/7/deliveries/5", {
      basedOn: 3,
      post: {
        ...{ channelId: "300", placement: "feed", language: "en", text: "Doors open" },
        thread: { title: "First steps", tagIds: ["501"] },
      },
    });
  });

  it("forgets the tags of a forum in another one, and the title out of them", async () => {
    const tags = [{ id: "501", name: "Talk" }];
    const forum = {
      ...connected(DISCORD),
      id: "301",
      name: "#ideas",
      forum: { tags: [], needsTag: false },
    };
    stored.channels = { items: [connected(LINKEDIN), forum], unavailable: [] };
    stored.delivery = social({
      post: {
        ...{ channel: DISCORD, placement: "feed", language: "en", text: "Doors open" },
        thread: { title: "First steps", tags },
      },
    });
    await open();
    await pickChannel("Discord: #ideas");
    expect(input("campaignPostTitle")).toHaveProperty("value", "First steps");
    await pickChannel("LinkedIn: Example");
    await save();
    expect(patch).toHaveBeenLastCalledWith("/api/campaigns/7/deliveries/5", {
      basedOn: 3,
      post: { channelId: "li", placement: "feed", language: "en", text: "Doors open" },
    });
  });

  it("chooses who is notified among the roles of the channel and the people of the server", async () => {
    const roles = [{ id: "701", name: "Hacker" }];
    const other = { ...connected(DISCORD), id: "302", name: "#team" };
    stored.channels = { items: [{ ...connected(DISCORD), roles }, other], unavailable: [] };
    stored.people = { items: [{ id: "801", name: "Ana", username: "ana.m" }] };
    stored.delivery = social({
      post: { channel: DISCORD, placement: "feed", language: "en", text: "Doors open" },
    });
    await open();
    await choose("combobox", /campaignPostMentions/);
    await choose("option", "@Hacker");
    await kit.person.user.type(
      getByRole(document.body, "combobox", { name: "genericSearchPlaceholder" }),
      "an",
    );
    await vi.waitFor(() => getByRole(document.body, "option", { name: "@Ana (ana.m)" }));
    await choose("option", "@Ana (ana.m)");
    await kit.person.user.keyboard("{Escape}");
    await save();
    const post = { channelId: "300", placement: "feed", language: "en", text: "Doors open" };
    expect(patch).toHaveBeenLastCalledWith("/api/campaigns/7/deliveries/5", {
      basedOn: 3,
      post: {
        ...post,
        mentions: [
          { kind: "role", id: "701" },
          { kind: "person", id: "801" },
        ],
      },
    });
  });

  it("turns the link of a LinkedIn page after an @ into a mention, while the text names it", async () => {
    const acme = { kind: "company" as const, id: "urn:li:organization:1", name: "Acme" };
    stored.accounts = { items: [acme] };
    await open();
    shows("campaignPostAccountHint");
    await kit.person.user.type(
      input("campaignEmailBody"),
      " with @https://www.linkedin.com/company/acme",
    );
    const option = await vi.waitFor(() =>
      getByRole(document.body, "option", { name: "@Acme", selected: true }),
    );
    expect(input("campaignEmailBody").getAttribute("aria-activedescendant")).toBe(option.id);
    await act(async () => kit.person.user.keyboard("{Enter}today"));
    expect(input("campaignEmailBody")).toHaveProperty("value", "Doors open with @Acme today");
    shows(/^campaignPostLinksTo/);
    await save();
    expect(patch).toHaveBeenLastCalledWith("/api/campaigns/7/deliveries/5", {
      basedOn: 3,
      post: {
        ...{ channelId: "li", placement: "feed", language: "en" },
        ...{ text: "Doors open with @Acme today", mentions: [acme] },
      },
    });
  });

  it("says why LinkedIn does not find a profile", async () => {
    await open();
    const link = " @https://www.linkedin.com/in/ana";
    await kit.person.user.type(input("campaignEmailBody"), link);
    await vi.waitFor(() => shows("campaignPostAccountNotFound"));
    stored.accounts = refusal("campaign_account_lookup_refused", 400);
    await kit.person.user.type(input("campaignEmailBody"), "-b");
    await vi.waitFor(() => shows("apiError_campaign_account_lookup_refused"));
  });

  it("only writes the handle where it is enough", async () => {
    stored.delivery = social({
      post: { channel: X, placement: "feed", language: "en", text: "Thanks" },
    });
    await open();
    await kit.person.user.type(input("campaignEmailBody"), " @https://x.com/acme");
    await choose("option", "@acme");
    expect(input("campaignEmailBody")).toHaveProperty("value", "Thanks @acme ");
    expect(get.mock.calls.some(([path]) => path.endsWith("/campaigns/accounts"))).toBe(false);
  });

  it("offers to notify everybody as something urgent, and says when the bot may not", async () => {
    const other = { ...connected(DISCORD), id: "302", name: "#team", canNotifyAll: false };
    stored.channels = {
      items: [{ ...connected(DISCORD), canNotifyAll: true }, other],
      unavailable: [],
    };
    stored.delivery = social({
      post: { channel: DISCORD, placement: "feed", language: "en", text: "Doors open" },
    });
    await open();
    hides("campaignPostCannotNotifyAll");
    await choose("combobox", /campaignPostMentions/);
    await choose("option", /^@everyone/);
    await kit.person.user.keyboard("{Escape}");
    shows("campaignPostOnlyUrgent_everyone");
    await save();
    const post = { channelId: "300", placement: "feed", language: "en", text: "Doors open" };
    expect(patch).toHaveBeenLastCalledWith("/api/campaigns/7/deliveries/5", {
      basedOn: 3,
      post: { ...post, mentions: [{ kind: "all", id: "everyone" }] },
    });
    await pickChannel("Discord: #team");
    hides("campaignPostOnlyUrgent_everyone");
    shows("campaignPostCannotNotifyAll");
  });

  it("forgets the roles that another channel cannot notify, and says when one is gone", async () => {
    const mentions = [
      { kind: "role" as const, id: "701", name: "Hacker" },
      { kind: "person" as const, id: "801", name: "Ana" },
    ];
    const other = { ...connected(DISCORD), id: "302", name: "#team" };
    stored.channels = { items: [connected(DISCORD), other], unavailable: [] };
    stored.delivery = social({
      post: { channel: DISCORD, placement: "feed", language: "en", text: "Doors open", mentions },
      problems: [{ assetId: null, reason: "mention_unavailable" }],
    });
    await open();
    shows("campaignDeliveryProblem_mention_unavailable");
    await pickChannel("Discord: #team");
    hides("campaignDeliveryProblem_mention_unavailable");
    await save();
    expect(patch).toHaveBeenLastCalledWith("/api/campaigns/7/deliveries/5", {
      basedOn: 3,
      post: {
        ...{ channelId: "302", placement: "feed", language: "en", text: "Doors open" },
        mentions: [{ kind: "person", id: "801" }],
      },
    });
  });

  it("says when the files are too heavy together", async () => {
    const heavy = [21, 22].map((id) => ({
      asset: file(id, { sizeBytes: 15_000_000 }),
      source: null,
    }));
    stored.delivery = social({
      ...{ post: { channel: DISCORD, placement: "feed", language: "en", text: "" }, items: heavy },
    });
    await open();
    await shows("campaignDeliveryProblem_files_too_heavy");
  });

  it("keeps the text when someone else changed the post meanwhile", async () => {
    await open();
    await write("campaignEmailBody", "Mine");
    stored.delivery = social({
      revision: 6,
      post: { channel: LINKEDIN, placement: "feed", language: "en", text: "Theirs" },
      items: [{ asset: file(22), source: null, altText: "Added by them" }],
    });
    patch.mockRejectedValueOnce(refusal("campaign_delivery_changed"));
    await save();
    shows("campaignPostConflict");
    expect(input("campaignEmailBody").value).toBe("Mine");
    await press("campaignPieceKeepMine");
    expect(patch).toHaveBeenLastCalledWith(
      "/api/campaigns/7/deliveries/5",
      expect.objectContaining({ basedOn: 6, post: expect.objectContaining({ text: "Mine" }) }),
    );
    expect(patch.mock.lastCall?.[1]).not.toHaveProperty("items");
  });

  it("says why the accounts cannot be read, and lets the text change", async () => {
    stored.channels = refusal("social_provider_unavailable", 503);
    await open();
    shows("apiError_social_provider_unavailable");
    await write("campaignEmailBody", "Still here");
    await save();
    expect(patch).toHaveBeenCalledOnce();
  });

  it("only reads for someone who cannot write", async () => {
    view.caps = new Set([CAMPAIGNS_READ]);
    await open();
    shows("Doors open");
    expect(queryByRole(document.body, "textbox")).toBeNull();
    for (const name of [/^campaignPost/, /^campaignPublish/, "campaignSchedule"]) noButton(name);
  });
});

describe("publishing a post (H53, #1420)", () => {
  it("approves the revision on screen", async () => {
    answerPost = () => approvedPost();
    await open();
    await press("campaignPostApprove");
    expect(post).toHaveBeenCalledWith("/api/campaigns/7/deliveries/5/approve", { revision: 3 });
    shows(/^campaignPostApprovedBy Noa Lago/);
    expect(queryByRole(document.body, "textbox")).toBeNull();
  });

  it("publishes at once after showing the post again", async () => {
    stored.delivery = approvedPost();
    answerPost = () => attempt({ status: "scheduled" });
    await open();
    await press("campaignPublishReview");
    expect(dialog().textContent).toContain("Doors open");
    await pressInDialog("campaignPublishOn LinkedIn");
    expect(post).toHaveBeenCalledWith("/api/campaigns/7/deliveries/5/publications", {
      revision: 4,
      schedule: null,
    });
    shows(/^campaignSendStartedBy/);
    noButton("campaignPublishReview");
    noButton("edit");
  });

  it("asks to confirm that it is urgent before notifying everybody", async () => {
    const mentions = [{ kind: "all" as const, id: "here", name: "here" }];
    stored.delivery = approvedPost({
      post: { channel: DISCORD, placement: "feed", language: "en", text: "Doors open", mentions },
    });
    answerPost = () => attempt({ status: "scheduled" });
    await open();
    await press("campaignPublishReview");
    expect(dialog().textContent).toContain("campaignPostOnlyUrgent_here");
    const publish = () => getByRole(dialog(), "button", { name: "campaignPublishOn Discord" });
    expect((publish() as HTMLButtonElement).disabled).toBe(true);
    await choose("checkbox", "campaignPostIsUrgent");
    await pressInDialog("campaignPublishOn Discord");
    expect(post).toHaveBeenCalledWith("/api/campaigns/7/deliveries/5/publications", {
      revision: 4,
      schedule: null,
    });
  });

  it("keeps the review open when the provider is not set up", async () => {
    stored.delivery = approvedPost();
    answerPost = () => refusal("social_provider_not_configured", 503);
    await open();
    await press("campaignPublishReview");
    await pressInDialog("campaignPublishOn LinkedIn");
    expect(dialog().textContent).toContain("apiError_social_provider_not_configured");
  });

  it("does not offer it without the permission, nor with a problem", async () => {
    stored.delivery = approvedPost({
      problems: [{ assetId: null, reason: "channel_disconnected" }],
    });
    await open();
    shows("campaignDeliveryProblem_channel_disconnected");
    expect((button("campaignPublishReview") as HTMLButtonElement).disabled).toBe(true);
    view.caps.delete(CAMPAIGNS_SEND);
    await open();
    noButton("campaignPublishReview");
  });

  it("moves and cancels what waits for its time", async () => {
    const waiting = attempt({
      status: "scheduled",
      schedule: { at: tomorrow(), timeZone: "Europe/Madrid" },
    });
    stored.delivery = approvedPost({ publication: waiting });
    await open();
    shows(/^campaignGoesOut/);
    answerPost = () => waiting;
    await press("campaignReschedule");
    await pressInDialog("campaignScheduleOn LinkedIn");
    expect(post).toHaveBeenLastCalledWith(
      "/api/campaigns/7/deliveries/5/publications/9/reschedule",
      { schedule: { at: expect.any(String), timeZone: expect.any(String) } },
    );
    answerPost = () => ({ ...waiting, status: "canceled" });
    await press("campaignUnschedule");
    expect(post).toHaveBeenLastCalledWith("/api/campaigns/7/deliveries/5/publications/9/cancel");
    hides(/^campaignGoesOut/);
    shows(/^campaignPostApprovedBy/);
  });

  it("follows the post until the network says that it is out", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      stored.delivery = approvedPost({ publication: attempt() });
      await open();
      const before = reads();
      stored.delivery = approvedPost({ publication: attempt({ status: "accepted" }) });
      await act(async () => vi.advanceTimersByTimeAsync(PUBLISHING_LOOK_MS));
      expect(reads()).toBe(before + 1);
      shows("campaignPublicationAcceptedHint");
      stored.delivery = approvedPost({
        publication: attempt({ status: "published", url: "https://social.example/1" }),
      });
      await act(async () => vi.advanceTimersByTimeAsync(ACCEPTED_LOOK_MS));
      const link = getByRole(document.body, "link", { name: /campaignPublicationSee LinkedIn/ });
      expect(link.getAttribute("href")).toBe("https://social.example/1");
      shows("campaignPostWasPublished");
      const after = reads();
      await act(async () => vi.advanceTimersByTimeAsync(ACCEPTED_LOOK_MS * 2));
      expect(reads()).toBe(after);
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps looking at one in doubt, which hackOS can still find", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      stored.delivery = approvedPost({
        publication: attempt({ status: "unknown", risk: "may_be_published" }),
      });
      await open();
      stored.delivery = approvedPost({ publication: attempt({ status: "published" }) });
      await act(async () => vi.advanceTimersByTimeAsync(ACCEPTED_LOOK_MS));
      shows("campaignPostWasPublished");
    } finally {
      vi.useRealTimers();
    }
  });

  it("holds back one that was to go out at once and still waits", async () => {
    const waiting = attempt({ status: "scheduled", error: "social_provider_unavailable" });
    stored.delivery = approvedPost({ publication: waiting });
    await open();
    noButton("campaignReschedule");
    answerPost = () => ({ ...waiting, status: "canceled" });
    await press("campaignPublicationHoldBack");
    expect(post).toHaveBeenLastCalledWith("/api/campaigns/7/deliveries/5/publications/9/cancel");
    button("campaignPublishReview");
    noButton("campaignPublicationHoldBack");
  });

  it("does not open the review again by itself when the post fails later", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const schedule = { at: tomorrow(), timeZone: "Europe/Madrid" };
      stored.delivery = approvedPost({ publication: attempt({ status: "scheduled", schedule }) });
      await open();
      await press("campaignReschedule");
      dialog();
      stored.delivery = approvedPost({ publication: attempt() });
      await act(async () => vi.advanceTimersByTimeAsync(86_400_000 + SCHEDULE_LOOK_MS));
      expect(queryByRole(document.body, "dialog")).toBeNull();
      stored.delivery = approvedPost({ publication: attempt({ status: "failed" }) });
      await act(async () => vi.advanceTimersByTimeAsync(PUBLISHING_LOOK_MS));
      button("campaignPublishReview");
      expect(queryByRole(document.body, "dialog")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks before approving a result that is not public yet (H60)", async () => {
    stored.delivery = social({ problems: [{ assetId: 21, reason: "result_not_public" }] });
    answerPost = () => refusal("campaign_result_not_public");
    await open();
    await press("campaignPostApprove");
    const asked = getByRole(document.body, "alertdialog");
    expect(asked.textContent).toContain("campaignPostApproveResultDesc");
    answerPost = () => approvedPost();
    await act(async () =>
      kit.person.user.click(getByRole(asked, "button", { name: "campaignPostApprove" })),
    );
    expect(post).toHaveBeenLastCalledWith("/api/campaigns/7/deliveries/5/approve", {
      revision: 3,
      confirmUnpublishedResult: true,
    });
    shows(/^campaignPostApprovedBy/);
  });

  it("says why it was not published, and lets it change and go out again", async () => {
    stored.delivery = approvedPost({
      publication: attempt({
        status: "failed",
        error: "social_content_rejected",
        providerReason: "Too bright.",
      }),
    });
    await open();
    shows("campaignPublicationProviderSays apiError_social_content_rejected Too bright");
    button("campaignPublishReview");
    await press("edit");
    input("campaignEmailBody");
  });

  it("asks what happened to one in doubt, and repeats the risk to publish it again", async () => {
    const doubt = attempt({ status: "unknown", risk: "may_be_published" });
    stored.delivery = approvedPost({ publication: doubt });
    await open();
    shows("campaignPublicationRisk_may_be_published");
    noButton("campaignPublishReview");
    answerPost = () => ({ ...doubt, status: "failed", risk: null });
    await press("campaignPublicationIsNotOut");
    expect(dialog().textContent).toContain("campaignPublicationAccept_may_be_published");
    await pressInDialog("campaignPublicationIsNotOut");
    expect(post).toHaveBeenLastCalledWith("/api/campaigns/7/deliveries/5/publications/9/resolve", {
      outcome: "not_published",
      acceptedRisk: "may_be_published",
    });
    button("campaignPublishReview");
  });

  it("asks again with the risk there is now when it changed meanwhile", async () => {
    const doubt = attempt({ status: "unknown", risk: "may_be_published" });
    stored.delivery = approvedPost({ publication: doubt });
    await open();
    await press("campaignPublicationIsNotOut");
    answerPost = () => {
      stored.delivery = approvedPost({ publication: { ...doubt, risk: "held_by_provider" } });
      return refusal("campaign_publication_risk");
    };
    await pressInDialog("campaignPublicationIsNotOut");
    expect(dialog().textContent).toContain("campaignPublicationAccept_held_by_provider");
    answerPost = () => ({ ...doubt, status: "failed", risk: null });
    await pressInDialog("campaignPublicationIsNotOut");
    expect(post).toHaveBeenLastCalledWith("/api/campaigns/7/deliveries/5/publications/9/resolve", {
      outcome: "not_published",
      acceptedRisk: "held_by_provider",
    });
  });

  it("saves the link of one in doubt that is out", async () => {
    const doubt = attempt({ status: "unknown", risk: "held_by_provider" });
    stored.delivery = approvedPost({ publication: doubt });
    answerPost = () => ({ ...doubt, status: "published", risk: null });
    await open();
    await press("campaignPublicationIsOut");
    await write("campaignPublicationUrl", "https://social.example/1");
    await pressInDialog("campaignPublicationIsOut");
    expect(post).toHaveBeenLastCalledWith("/api/campaigns/7/deliveries/5/publications/9/resolve", {
      outcome: "published",
      url: "https://social.example/1",
    });
  });

  describe("correcting one that is out", () => {
    const words = { placement: "feed", language: "en", text: "Doors open" } as const;
    const correction = {
      ...{ id: 3, text: "Doors open at 10", title: "Welcome", isConfirmed: true },
      ...{ author: { name: "Noa", surname: "Lago" }, createdAt: "2026-12-01T11:00:00.000Z" },
    };
    const out = (changes: Partial<CampaignPublication> = {}) => {
      const content = { ...words, channel: DISCORD, thread: { title: "Hello", tags: [] } };
      return approvedPost({
        post: content,
        publication: attempt({
          ...{ status: "published", providerPostId: "77", content: { ...content, files: [] } },
          ...changes,
        }),
      });
    };

    it("sends the whole text and the title, and shows them", async () => {
      stored.delivery = out();
      await open();
      shows("campaignPostOnlyCorrect");
      await press("campaignPostCorrect");
      const send = getByRole(dialog(), "button", { name: "campaignPostCorrect" });
      expect(send).toHaveProperty("disabled", true);
      await write("campaignPostTitle", "Welcome");
      await write("campaignEmailBody", "Doors open at 10");
      answerPost = () => ({ ...stored.delivery.publication, correction });
      await pressInDialog("campaignPostCorrect");
      expect(post).toHaveBeenLastCalledWith(
        "/api/campaigns/7/deliveries/5/publications/9/correct",
        { text: "Doors open at 10", title: "Welcome", basedOn: null },
      );
      expect(queryByRole(document.body, "dialog")).toBeNull();
      shows("Doors open at 10");
      shows(/campaignPostCorrectedBy/);

      answerPost = () => social({ id: 8 });
      await press("campaignEmailCopy");
      expect(patch.mock.lastCall?.[1]).toMatchObject({
        post: { text: "Doors open at 10", thread: { title: "Welcome" } },
      });
    });

    it("lets the same text go again while nobody knows if it arrived", async () => {
      stored.delivery = out({ correction: { ...correction, isConfirmed: false } });
      await open();
      shows("campaignPostCorrectionInDoubt");
      await press("campaignPostCorrect");
      answerPost = () => ({ ...stored.delivery.publication, correction });
      await pressInDialog("campaignPostCorrect");
      expect(post.mock.lastCall?.[1]).toEqual({
        ...{ text: "Doors open at 10", title: "Welcome", basedOn: 3 },
      });
      hides("campaignPostCorrectionInDoubt");
    });

    it("says nothing while somebody else's is on its way, and then how it ended", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      stored.delivery = out({ correction: { ...correction, isConfirmed: null } });
      await open();
      hides("campaignPostCorrectionInDoubt");
      hides(/campaignPostCorrectedBy/);
      stored.delivery = out({ correction });
      await act(async () => vi.advanceTimersByTimeAsync(PUBLISHING_LOOK_MS));
      shows(/campaignPostCorrectedBy/);
    });

    it("keeps what was written when somebody else corrected it first", async () => {
      stored.delivery = out();
      await open();
      await press("campaignPostCorrect");
      await write("campaignEmailBody", "Mine");
      answerPost = () => refusal("campaign_publication_corrected");
      await pressInDialog("campaignPostCorrect");
      expect(dialog().textContent).toContain("apiError_campaign_publication_corrected");
      expect(getByRole(dialog(), "textbox", { name: "campaignEmailBody" })).toHaveProperty(
        "value",
        "Mine",
      );
    });

    it.each([
      ["without the permission to approve", CAMPAIGNS_APPROVE, {}],
      ["without the permission to publish", CAMPAIGNS_SEND, {}],
      ["when hackOS does not know which post it is", null, { providerPostId: null }],
    ])("is not offered %s", async (_when, missing, changes) => {
      if (missing) view.caps.delete(missing);
      stored.delivery = out(changes);
      await open();
      noButton("campaignPostCorrect");
    });
  });
});

describe("asking a company to approve the post (#2207)", () => {
  const ACME = { enterpriseId: 7, name: "Acme", isPublic: false } as CampaignCompany;
  const review = (changes: Partial<CampaignCompanyReview> = {}): CampaignCompanyReview => ({
    ...{ enterpriseId: 7, name: "Acme", status: "pending", comment: null },
    ...{ requestedAt: "2026-12-01T10:00:00.000Z", decidedAt: null, decidedBy: null },
    ...changes,
  });
  const waiting = (changes?: Partial<CampaignCompanyReview>) =>
    social({
      companyReviews: [review(changes)],
      problems: [{ assetId: null, reason: "company_review_pending" }],
    });

  it("asks the chosen one, and then waits for it", async () => {
    stored.companies = { items: [ACME] };
    answerPost = () => waiting();
    await open();
    await choose("combobox", /enterpriseLabel/);
    await choose("option", /campaignCompanyHiddenName/);
    await press("companyReviewAsk");
    expect(post).toHaveBeenCalledWith("/api/campaigns/7/deliveries/5/company-reviews", {
      enterpriseId: 7,
    });
    shows("companyReviewPending");
    shows("campaignPostApproveCompanyFirst");
    expect(button("campaignPostApprove").hasAttribute("disabled")).toBe(true);
  });

  it("says what the company wants to change, and can stop asking", async () => {
    stored.delivery = waiting({ status: "changes_requested", comment: "Use the new logo" });
    vi.mocked(api.delete).mockResolvedValue(social({ companyReviews: [] }));
    await open();
    shows("Use the new logo");
    await press(/^remove Acme/);
    expect(api.delete).toHaveBeenCalledWith("/api/campaigns/7/deliveries/5/company-reviews/7");
    hides("Use the new logo");
  });
});
