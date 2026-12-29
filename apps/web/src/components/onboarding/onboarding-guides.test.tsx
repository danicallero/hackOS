import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/api";
import { setServerStateIdentity } from "@/lib/server-state";
import { setupBrowserStorage } from "@/test/memory-storage";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

type Row = Record<string, unknown>;
const state = vi.hoisted(() => ({
  me: {} as Record<string, unknown>,
  router: {} as Record<string, (path: string) => void>,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => state.router,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@/lib/i18n", async (importOriginal) => {
  const t = (key: string, values?: Record<string, string | number>) =>
    values ? `${key} ${Object.values(values).join("/")}` : key;
  return {
    ...(await importOriginal<typeof import("@/lib/i18n")>()),
    useLocale: () => ({ t, language: "es" }),
  };
});
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const refresh = vi.hoisted(() => () => Promise.resolve());
vi.mock("@/lib/session", () => ({
  useSessionContext: () => ({ me: state.me, refresh }),
  useCan: () => true,
}));
vi.mock("@/lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api")>()),
  api: { get: vi.fn(), put: vi.fn(), post: vi.fn(), delete: vi.fn() },
}));
// The real one shows its image only once it loads, which never happens here.
vi.mock("@/components/common/user-avatar", () => ({
  UserAvatar: ({ image }: { image?: string | null }) => <span data-photo={image ?? "none"} />,
}));
vi.mock("@/components/help-desk/shared", () => ({
  TopicsPicker: ({ onChange }: { onChange: (topics: Row[]) => void }) => (
    <button type="button" onClick={() => onChange([{ id: 3, name: "React" }])}>
      pick-topic
    </button>
  ),
}));
const HOURS = { startsAt: "2027-02-27T10:00:00.000Z", endsAt: "2027-02-27T12:00:00.000Z" };
vi.mock("@/components/help-desk/availability-editor", () => ({
  AvailabilityEditor: ({ onSave }: { onSave: (intervals: Row[]) => Promise<unknown> }) => (
    <button type="button" onClick={() => void onSave([HOURS])}>
      add-hours
    </button>
  ),
}));
vi.mock("@/components/help-desk/availability-timeline", () => ({
  AvailabilityTimeline: () => <p>timeline</p>,
}));

import { OnboardingFlow } from "@/components/onboarding/onboarding-flow";

/** The API these steps talk to, with the server's own rule: offering help also shares (H61). */
let profile: Row;
let helper: Row;
let steps: Row[];
let writes: { path: string; body: Row }[];
let failNext: string | null;

const listed = (step: string, status = "pending", actions?: string[]) => ({
  step,
  status,
  required: false,
  deferredUntil: null,
  decided: status !== "pending",
  actions: actions ?? (status === "pending" ? ["complete", "defer", "skip", "decline"] : []),
});

async function get(path: string) {
  if (path === "/api/me/public-profile") return structuredClone(profile);
  if (path === "/api/me/helper-profile") return structuredClone(helper);
  if (path === "/api/me/github") return { configured: true, login: null };
  if (path === "/api/me/discord") return { canLink: true, username: null, profileUrl: null };
  if (path === "/api/me/onboarding") return { eventKey: "test", revision: 1, steps };
  throw new Error(`unexpected GET ${path}`);
}

async function put(path: string, body: unknown) {
  if (failNext && path.startsWith(failNext)) {
    failNext = null;
    throw new Error("down");
  }
  const change = body as Row;
  writes.push({ path, body: change });
  if (path === "/api/me/public-profile") {
    const { completeOnboarding: _, ...stored } = change;
    profile = { ...profile, ...stored };
    return structuredClone(profile);
  }
  if (path === "/api/me/helper-profile/availability") {
    helper = { ...helper, availability: change.intervals };
    return structuredClone(helper);
  }
  if (path === "/api/me/helper-profile") {
    if (change.published && !helper.published) profile = { ...profile, directoryVisible: true };
    const topics = (change.topicIds as number[]).map((id) => ({ id, name: "React" }));
    helper = { ...helper, published: change.published, topics };
    return structuredClone(helper);
  }
  if (path.startsWith("/api/me/onboarding/")) {
    const status = { complete: "completed", decline: "declined", defer: "deferred" }[
      change.action as string
    ] as string;
    const name = path.split("/").at(-1) as string;
    steps = steps.map((item) => (item.step === name ? listed(name, status) : item));
  }
  return undefined;
}

let container: HTMLDivElement;
let root: Root;

async function settle() {
  for (let turn = 0; turn < 5; turn++) await act(async () => undefined);
}
async function open(address = "/onboarding?step=networking") {
  window.history.replaceState(null, "", address);
  await render();
}
async function render() {
  await act(async () => root.render(<OnboardingFlow />));
  await settle();
}
/** The page is loaded again: nothing in memory is left, and the tab's storage is. */
async function reload() {
  act(() => root.unmount());
  setServerStateIdentity(null);
  setServerStateIdentity(7);
  root = createRoot(container);
  await render();
}

const heading = () => container.querySelector("h1")?.textContent;
const findButton = (label: string) =>
  [...container.querySelectorAll("button")].find(
    (item) => item.textContent === label || item.getAttribute("aria-label") === label,
  );
async function press(label: string) {
  const button = findButton(label);
  if (!button) throw new Error(`no button ${label} on ${heading()}`);
  await act(async () => button.click());
  await settle();
}
async function choose(label: string) {
  const radio = [...container.querySelectorAll<HTMLInputElement>("input[type=radio]")].find(
    (item) =>
      document.getElementById(item.getAttribute("aria-labelledby") ?? "")?.textContent === label,
  );
  if (!radio) throw new Error(`no choice ${label}`);
  await act(async () => radio.click());
  await press("onboardingContinue");
}
async function type(value: string) {
  const field = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    "form input:not([type=file]), form textarea",
  );
  if (!field) throw new Error("no field");
  const prototype = Object.getPrototypeOf(field);
  await act(async () => {
    Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function travel(address: string) {
  window.history.replaceState(null, "", address);
  await act(async () => window.dispatchEvent(new PopStateEvent("popstate")));
  await settle();
}
const saved = (path: string) => writes.filter((write) => write.path === path);
const decisions = () =>
  writes
    .filter(({ path }) => path.startsWith("/api/me/onboarding/"))
    .map(({ path, body }) => `${path.split("/").at(-1)}:${body.action}`);

setupBrowserStorage();

beforeEach(() => {
  setServerStateIdentity(null);
  setServerStateIdentity(7);
  state.me = { id: 7, name: "Uxía", surname: "Prol", image: null, attendanceKind: "participant" };
  state.router = { push: vi.fn(), replace: vi.fn() };
  profile = {
    directoryVisible: false,
    showSurname: false,
    showPhoto: false,
    showProject: false,
    showGithub: true,
    showDiscord: false,
    headline: null,
    bio: null,
    locationNote: "Mesa 4",
    socials: [],
    shareCv: false,
    cv: null,
    consentedAt: null,
    preview: {
      userId: 7,
      displayName: "Uxía P.",
      photoUrl: null,
      headline: null,
      bio: null,
      locationNote: null,
      socials: [],
      cvUrl: null,
      projects: [],
      challenges: [],
    },
  };
  helper = {
    eligible: true,
    published: false,
    topics: [],
    availability: [],
    suggestedInterval: null,
    challengeIds: [],
    challengeOptions: [],
  };
  steps = [listed("networking"), listed("mentor_profile"), listed("completion")];
  writes = [];
  failNext = null;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.mocked(api.get).mockImplementation(get as typeof api.get);
  vi.mocked(api.put).mockImplementation(put as typeof api.put);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

describe("sharing the profile (H55)", () => {
  it("shares nothing with Not now, and records the answer", async () => {
    await open();
    expect(heading()).toBe("shareAskTitle");
    await choose("shareNo");
    expect(saved("/api/me/public-profile")).toHaveLength(1);
    expect(profile.directoryVisible).toBe(false);
    expect(decisions()).toEqual(["networking:decline"]);
    expect(heading()).toBe("mentorAskTitle");
  });

  it("publishes only with the last button, after saving each answer hidden and by itself", async () => {
    await open();
    await choose("shareYes");
    expect(heading()).toBe("shareNameTitle");
    expect(document.activeElement?.textContent).toBe("shareNameTitle");
    expect(container.textContent).toContain("onboardingQuestionOf 1/4");
    await press("onboardingContinue");
    expect(writes).toEqual([]);

    await type("Backend");
    await press("onboardingContinue");
    expect(saved("/api/me/public-profile")[0].body).toMatchObject({
      directoryVisible: false,
      headline: "Backend",
      bio: null,
      // Asked nowhere here, so it stays.
      locationNote: "Mesa 4",
    });
    expect(heading()).toBe("shareBioTitle");
    await press("skip");
    await press("skip");
    expect(writes).toHaveLength(1);

    expect(heading()).toBe("shareReadyTitle");
    expect(container.textContent).toContain("shareFactGalleryTitle");
    expect(profile.directoryVisible).toBe(false);
    await press("shareConfirm");
    expect(profile).toMatchObject({ directoryVisible: true, headline: "Backend" });
    expect(decisions()).toEqual(["networking:complete"]);
  });

  it("publishes nothing when left halfway, and opens again on the same page", async () => {
    await open();
    await choose("shareYes");
    await press("onboardingContinue");
    await type("Backend");
    await press("onboardingLater");
    expect(profile).toMatchObject({ directoryVisible: false, headline: "Backend" });
    expect(decisions()).toEqual(["networking:defer"]);
    // The tab was closed: only this browser's own note of the page is left.
    window.sessionStorage.clear();
    window.history.replaceState(null, "", "/onboarding?step=networking");
    await reload();
    expect(heading()).toBe("shareHeadlineTitle");
    expect(window.location.search).toBe("?step=networking&part=headline");
  });

  it("keeps what is typed and the page after a reload", async () => {
    await open("/onboarding?step=networking&part=bio");
    await type("Hago mapas");
    await reload();
    expect(heading()).toBe("shareBioTitle");
    expect(container.querySelector("textarea")?.value).toBe("Hago mapas");
    expect(writes).toEqual([]);
  });

  it("turns pages with the browser's Back and Forward without writing", async () => {
    await open();
    await choose("shareYes");
    await press("onboardingContinue");
    await type("Backend");
    await travel("/onboarding?step=networking&part=name");
    expect(heading()).toBe("shareNameTitle");
    await travel("/onboarding?step=networking&part=headline");
    expect(container.querySelector<HTMLInputElement>("form input")?.value).toBe("Backend");
    expect(writes).toEqual([]);
  });

  it("stays on the page with the answer when a save fails", async () => {
    await open("/onboarding?step=networking&part=headline");
    await type("Backend");
    failNext = "/api/me/public-profile";
    await press("onboardingContinue");
    expect(heading()).toBe("shareHeadlineTitle");
    expect(container.querySelector("[role=alert]")).not.toBeNull();
    expect(container.querySelector<HTMLInputElement>("form input")?.value).toBe("Backend");
    await press("onboardingContinue");
    expect(profile.headline).toBe("Backend");
    expect(heading()).toBe("shareBioTitle");
  });

  it("does not move on with a link the server would refuse", async () => {
    profile = { ...profile, socials: [{ kind: "website", url: "https://uxia.example" }] };
    await open("/onboarding?step=networking&part=link");
    await type("not a link");
    await press("onboardingContinue");
    expect(heading()).toBe("shareLinkTitle");
    expect(container.textContent).toContain("networkingLinkInvalid");
    expect(writes).toEqual([]);
  });

  it("changes nothing for somebody who already shares until they save at the end", async () => {
    profile = { ...profile, directoryVisible: true, headline: "Antes" };
    steps[0] = listed("networking", "completed");
    await open();
    expect(heading()).toBe("shareAskTitleShared");
    await choose("guideReview");
    await press("onboardingContinue");
    await type("Ahora");
    for (const label of ["onboardingContinue", "skip", "skip"]) await press(label);
    expect(heading()).toBe("sharePreviewTitleShared");
    expect(writes).toEqual([]);
    await press("saveChanges");
    expect(profile).toMatchObject({ directoryVisible: true, headline: "Ahora" });
  });

  it("leaves a shared profile exactly as it is", async () => {
    profile = { ...profile, directoryVisible: true };
    await open();
    await choose("guideKeep");
    expect(saved("/api/me/public-profile")).toEqual([]);
    expect(profile.directoryVisible).toBe(true);
    expect(decisions()).toEqual(["networking:complete"]);
  });

  it("holds the answers back while teams see the hidden profile at the help desk", async () => {
    helper = { ...helper, published: true };
    await open("/onboarding?step=networking&part=ask");
    expect(container.textContent).toContain("shareYesEffectHelpDesk");
    expect(container.textContent).toContain("shareNoEffectHelpDesk");
    act(() => root.unmount());
    root = createRoot(container);
    await open("/onboarding?step=networking&part=headline");
    await type("Backend");
    await press("onboardingContinue");
    expect(heading()).toBe("shareBioTitle");
    expect(writes).toEqual([]);
  });

  it("never undoes a profile shared in another tab meanwhile", async () => {
    await open();
    profile = { ...profile, directoryVisible: true };
    await choose("shareNo");
    expect(profile.directoryVisible).toBe(true);
    expect(writes).toEqual([]);
    expect(heading()).toBe("shareAskTitleShared");
    expect(container.textContent).toContain("guideChangedElsewhere");
  });

  it("offers the photo's own switch only while there is a photo", async () => {
    await open("/onboarding?step=networking&part=name");
    expect(container.textContent).not.toContain("networkingShowPhoto");
    state.me = { ...state.me, image: "/api/users/7/photo" };
    await render();
    const labels = [...container.querySelectorAll("form li:has([role=checkbox])")].map(
      (row) => row.textContent,
    );
    expect(labels).toEqual([
      "networkingShowPhoto",
      "networkingShowSurname",
      "publicProfileShowProject",
    ]);
    const card = () => container.querySelector("[data-photo]")?.getAttribute("data-photo");
    const photo = container.querySelector<HTMLButtonElement>("form [role=checkbox]");
    expect(card()).toBe("none");
    await act(async () => photo?.click());
    expect(card()).toContain("/api/users/7/photo");
    await act(async () => photo?.click());
    expect(card()).toBe("none");
  });
});

describe("offering help as a mentor (H61, H62)", () => {
  const start = "/onboarding?step=mentor_profile";

  it("offers nobody before the last button, and says first that the profile is shared too", async () => {
    await open(start);
    await choose("onboardingMentorYes");
    await press("pick-topic");
    await press("onboardingContinue");
    expect(saved("/api/me/helper-profile")[0].body).toEqual({ published: false, topicIds: [3] });
    await press("add-hours");
    await press("onboardingContinue");
    expect(helper).toMatchObject({ published: false, availability: [HOURS] });
    expect(heading()).toBe("mentorReadyTitle");
    expect(container.textContent).toContain("mentorAlsoShares");
    expect(profile.directoryVisible).toBe(false);
    await press("mentorConfirm");
    expect(helper).toMatchObject({ published: true, topics: [{ id: 3 }], availability: [HOURS] });
    expect(saved("/api/me/mentor-profile")[0].body).toEqual({ published: true });
    expect(decisions()).toEqual(["mentor_profile:complete"]);
  });

  it("does not talk about sharing to somebody who already shares", async () => {
    profile = { ...profile, directoryVisible: true };
    await open(`${start}&part=preview`);
    expect(heading()).toBe("mentorPreviewTitle");
    expect(container.textContent).not.toContain("mentorAlsoShares");
  });

  it("leaves a mentor as they are", async () => {
    helper = { ...helper, published: true };
    await open(start);
    expect(heading()).toBe("mentorAskTitleOffering");
    await choose("guideKeep");
    expect(saved("/api/me/helper-profile")).toEqual([]);
    expect(decisions()).toEqual(["mentor_profile:complete"]);
  });

  it("gives an accepted mentor, who cannot turn it down, one answer already chosen", async () => {
    steps[1] = listed("mentor_profile", "pending", ["complete", "defer"]);
    await open(start);
    expect(container.querySelectorAll("input[type=radio]")).toHaveLength(1);
    await press("onboardingContinue");
    expect(heading()).toBe("mentorTopicsTitle");
  });

  it("asks nothing about mentoring to somebody who is not eligible", async () => {
    steps = [listed("networking"), listed("completion")];
    await open(`${start}&part=topics`);
    expect(heading()).toBe("shareAskTitle");
    expect(writes).toEqual([]);
  });
});
