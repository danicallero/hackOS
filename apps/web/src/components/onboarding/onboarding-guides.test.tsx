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
const HEADLINE = "form input:not([type=file], [type=checkbox])";
const BIO = "form textarea";
async function type(value: string, into = HEADLINE) {
  const field = container.querySelector<HTMLInputElement | HTMLTextAreaElement>(into);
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
  steps = [listed("networking"), listed("completion")];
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

const networking = (part?: string) => `/onboarding?step=networking${part ? `&part=${part}` : ""}`;

describe("sharing the profile (H55)", () => {
  it("shares nothing with Not now, and records the answer", async () => {
    await open();
    expect(heading()).toBe("shareAskTitle");
    await choose("shareNo");
    expect(saved("/api/me/public-profile")).toHaveLength(1);
    expect(profile.directoryVisible).toBe(false);
    expect(decisions()).toEqual(["networking:decline"]);
  });

  it("publishes only with the last button, after saving the whole card hidden", async () => {
    await open();
    await choose("shareYes");
    expect(heading()).toBe("shareNameTitle");
    expect(document.activeElement?.textContent).toBe("shareNameTitle");
    expect(container.textContent).not.toContain("onboardingQuestionOf");
    await type("Backend");
    await type("Hago mapas", BIO);
    await press("onboardingContinue");
    expect(saved("/api/me/public-profile")).toHaveLength(1);
    expect(profile).toMatchObject({
      directoryVisible: false,
      headline: "Backend",
      bio: "Hago mapas",
      // Asked nowhere here, so it stays.
      locationNote: "Mesa 4",
    });

    expect(heading()).toBe("shareReadyTitle");
    expect(container.textContent).toContain("shareFactGalleryTitle");
    await press("shareConfirm");
    expect(profile).toMatchObject({ directoryVisible: true, headline: "Backend" });
    expect(decisions()).toEqual(["networking:complete"]);
  });

  it("publishes nothing when left halfway, and opens again on the same page", async () => {
    await open();
    await choose("shareYes");
    await type("Backend");
    await press("onboardingLater");
    expect(profile).toMatchObject({ directoryVisible: false, headline: "Backend" });
    expect(decisions()).toEqual(["networking:defer"]);
    // The tab was closed: only this browser's own note of the page is left.
    window.sessionStorage.clear();
    window.history.replaceState(null, "", networking());
    await reload();
    expect(heading()).toBe("shareNameTitle");
    expect(window.location.search).toBe("?step=networking&part=card");
  });

  it("starts over from a page an earlier version had", async () => {
    await open(networking("headline"));
    expect(heading()).toBe("shareAskTitle");
  });

  it("keeps what is typed and the page after a reload", async () => {
    await open(networking("card"));
    await type("Hago mapas", BIO);
    await reload();
    expect(heading()).toBe("shareNameTitle");
    expect(container.querySelector("textarea")?.value).toBe("Hago mapas");
    expect(writes).toEqual([]);
  });

  it("turns pages with the browser's Back and Forward without writing", async () => {
    await open();
    await choose("shareYes");
    await type("Backend");
    await travel(networking("ask"));
    expect(heading()).toBe("shareAskTitle");
    await travel(networking("card"));
    expect(container.querySelector<HTMLInputElement>(HEADLINE)?.value).toBe("Backend");
    expect(writes).toEqual([]);
  });

  it("stays on the page with the answer when a save fails", async () => {
    await open(networking("card"));
    await type("Backend");
    failNext = "/api/me/public-profile";
    await press("onboardingContinue");
    expect(heading()).toBe("shareNameTitle");
    expect(container.querySelector("[role=alert]")).not.toBeNull();
    expect(container.querySelector<HTMLInputElement>(HEADLINE)?.value).toBe("Backend");
    await press("onboardingContinue");
    expect(profile.headline).toBe("Backend");
    expect(heading()).toBe("shareReadyTitle");
  });

  it("takes more than one link", async () => {
    const LINK = "input[aria-label=publicProfileLinkUrl]";
    await open();
    await choose("shareYes");
    await type("noa", LINK);
    await press("publicProfileAddLink");
    await type("noa_ig", `li:nth-child(2) ${LINK}`);
    await press("onboardingContinue");
    expect(profile.socials).toHaveLength(2);
  });

  it("does not move on with a link the server would refuse", async () => {
    profile = { ...profile, socials: [{ kind: "website", url: "not a link" }] };
    await open(networking("card"));
    await press("onboardingContinue");
    expect(heading()).toBe("shareNameTitle");
    expect(container.textContent).toContain("networkingLinkInvalid");
    expect(writes).toEqual([]);
  });

  it("changes nothing for somebody who already shares until they save at the end", async () => {
    profile = { ...profile, directoryVisible: true, headline: "Antes" };
    steps[0] = listed("networking", "completed");
    await open();
    expect(heading()).toBe("shareAskTitleShared");
    await choose("guideReview");
    await type("Ahora");
    await press("onboardingContinue");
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
    await open(networking("ask"));
    expect(container.textContent).toContain("shareYesEffectHelpDesk");
    expect(container.textContent).toContain("shareNoEffectHelpDesk");
    act(() => root.unmount());
    root = createRoot(container);
    await open(networking("card"));
    await type("Backend");
    await press("onboardingContinue");
    expect(heading()).toBe("shareReadyTitle");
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
    await open(networking("card"));
    expect(container.textContent).not.toContain("networkingShowPhoto");
    state.me = { ...state.me, image: "/api/users/7/photo" };
    await render();
    const labels = [...container.querySelectorAll("form li:has([role=checkbox])")].map(
      (row) => row.textContent,
    );
    expect(labels.slice(0, 3)).toEqual([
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
  beforeEach(() => {
    steps = [listed("networking", "declined"), listed("mentor_profile"), listed("completion")];
  });

  it("offers nobody before the last button, and says first that the profile is shared too", async () => {
    await open(start);
    await choose("onboardingMentorYes");
    expect(heading()).toBe("mentorOfferTitle");
    await press("pick-topic");
    await press("add-hours");
    await press("onboardingContinue");
    expect(saved("/api/me/helper-profile")[0].body).toEqual({ published: false, topicIds: [3] });
    expect(helper).toMatchObject({ published: false, availability: [HOURS] });
    expect(heading()).toBe("mentorReadyTitle");
    expect(container.textContent).toContain("mentorAlsoShares");
    expect(profile.directoryVisible).toBe(false);
    await press("mentorConfirm");
    expect(helper).toMatchObject({ published: true, topics: [{ id: 3 }], availability: [HOURS] });
    expect(saved("/api/me/mentor-profile")[0].body).toEqual({ published: true });
    expect(decisions()).toEqual(["mentor_profile:complete"]);
  });

  it("lets anybody say no, an accepted mentor too", async () => {
    state.me = { ...state.me, attendanceKind: "mentor" };
    await open(start);
    await choose("onboardingNotTechnical");
    expect(decisions()).toEqual(["mentor_profile:decline"]);
    expect(helper.published).toBe(false);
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

  it("asks nothing about mentoring to somebody who is not eligible", async () => {
    steps = [listed("networking"), listed("completion")];
    await open(`${start}&part=offer`);
    expect(heading()).toBe("shareAskTitle");
    expect(writes).toEqual([]);
  });
});

describe("both profiles at once (H55, H61)", () => {
  const start = "/onboarding?step=both";
  beforeEach(() => {
    steps = [listed("networking"), listed("mentor_profile"), listed("completion")];
  });

  it("asks once, and only the last button publishes the two", async () => {
    await open(start);
    expect(heading()).toBe("bothAskTitle");
    await choose("bothYes");
    expect(container.textContent).toContain("onboardingQuestionOf 1/2");
    await type("Backend");
    await press("onboardingContinue");
    expect(heading()).toBe("mentorOfferTitle");
    await press("pick-topic");
    await press("onboardingContinue");
    expect(heading()).toBe("mentorReadyTitle");
    expect(container.textContent).toContain("shareFactScreensBody");
    expect(container.textContent).toContain("Backend");
    expect(profile).toMatchObject({ directoryVisible: false, headline: "Backend" });
    expect(helper.published).toBe(false);

    await press("mentorConfirm");
    expect(profile).toMatchObject({ directoryVisible: true, headline: "Backend" });
    expect(helper).toMatchObject({ published: true, topics: [{ id: 3 }] });
    expect(decisions()).toEqual(["networking:complete", "mentor_profile:complete"]);
  });

  it("shares only the profile, and does not ask about helping again", async () => {
    await open(start);
    await choose("bothShareOnly");
    await press("onboardingContinue");
    expect(heading()).toBe("shareReadyTitle");
    await press("shareConfirm");
    expect(profile.directoryVisible).toBe(true);
    expect(helper.published).toBe(false);
    expect(decisions()).toEqual(["networking:complete", "mentor_profile:decline"]);
  });

  it("publishes nothing with Not now", async () => {
    await open(start);
    await choose("shareNo");
    expect(profile.directoryVisible).toBe(false);
    expect(helper.published).toBe(false);
    expect(decisions()).toEqual(["networking:decline", "mentor_profile:decline"]);
  });

  it("puts both off, and comes back to the same page with the same answer", async () => {
    await open(start);
    await choose("bothYes");
    await press("onboardingContinue");
    await press("pick-topic");
    await press("onboardingLater");
    expect(decisions()).toEqual(["networking:defer", "mentor_profile:defer"]);
    expect(helper).toMatchObject({ published: false, topics: [{ id: 3 }] });
    window.sessionStorage.clear();
    window.history.replaceState(null, "", networking());
    await reload();
    expect(heading()).toBe("mentorOfferTitle");
  });

  it("publishes neither when the support profile cannot be published, and a retry ends it", async () => {
    await open(`${start}&part=bothCard`);
    await type("Backend");
    await press("onboardingContinue");
    await press("onboardingContinue");
    failNext = "/api/me/helper-profile";
    await press("mentorConfirm");
    expect(heading()).toBe("mentorReadyTitle");
    expect(profile).toMatchObject({ directoryVisible: false, headline: "Backend" });
    expect(decisions()).toEqual([]);
    await press("mentorConfirm");
    expect(profile.directoryVisible).toBe(true);
    expect(decisions()).toEqual(["networking:complete", "mentor_profile:complete"]);
  });

  it("repeats only the answer that was not stored", async () => {
    await open(start);
    failNext = "/api/me/onboarding/mentor_profile";
    await choose("shareNo");
    expect(decisions()).toEqual(["networking:decline"]);
    await press("onboardingContinue");
    expect(decisions()).toEqual(["networking:decline", "mentor_profile:decline"]);
  });

  it("asks about each apart when teams already see the profile", async () => {
    helper = { ...helper, published: true };
    await open(start);
    expect(heading()).toBe("shareAskTitle");
    expect(container.textContent).toContain("shareNoEffectHelpDesk");
  });
});
