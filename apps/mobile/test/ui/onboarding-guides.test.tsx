import type { OnboardingStatus, OnboardingStep } from "@hackos/shared/onboarding";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { type ComponentProps, useReducer, useState } from "react";
import { PageContext } from "@/components/onboarding-frame";
import { MentorStep } from "@/components/onboarding-mentor-step";
import { NetworkingStep } from "@/components/onboarding-share-step";
import { renderMobile } from "./render";

// H55, H61: the profile questions of the onboarding, against a small stand-in for the API.

const mockApiFetch = jest.fn();
const mockPush = jest.fn();
const mockStorage = new Map<string, string>();

jest.mock("@/lib/api", () => ({
  API_URL: "",
  ApiError: class ApiError extends Error {},
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));
jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => mockStorage.get(key) ?? null,
    setItem: async (key: string, value: string) => void mockStorage.set(key, value),
    removeItem: async (key: string) => void mockStorage.delete(key),
  },
}));
jest.mock("expo-router", () => ({
  useIsFocused: () => true,
  useRouter: () => ({ push: mockPush }),
}));
let mockMe: Record<string, unknown> = {};
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({ me: mockMe, refetch: jest.fn() }),
}));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#000000" }) }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/components/app-menu", () => ({
  MenuView: ({ children }: { children: unknown }) => children,
}));
let mockPhoto: { onShown: () => void; savesSwitch?: boolean } | undefined;
// The photo control has its own tests (profile-photo-menu.test.tsx).
jest.mock("@/components/profile-photo-menu", () => ({
  ProfilePhotoMenu: ({ publicProfile }: { publicProfile: typeof mockPhoto }) => {
    mockPhoto = publicProfile;
    return null;
  },
}));
jest.mock("@/components/person-avatar", () => ({
  PersonAvatar: ({ testID, uri }: { testID?: string; uri: string | null }) =>
    require("react").createElement(require("react-native").View, {
      testID,
      accessibilityHint: uri ?? "default",
    }),
}));
jest.mock("@/lib/haptics", () => require("./haptics-mock").hapticsMock());

type Profile = Record<string, unknown> & { directoryVisible: boolean };
let profile: Profile;
let helper: Record<string, unknown> & { published: boolean };
let mentorPublished: boolean;
let offline: boolean;

const surname = () => (profile.showSurname ? " Costa" : " C.");

function answer(path: string, init?: { method?: string; body?: string }) {
  if (offline) throw new TypeError("Network request failed");
  const body = init?.body ? JSON.parse(init.body) : null;
  switch (path) {
    case "/api/me/public-profile":
      if (body) {
        profile = { ...profile, ...body };
        if (body.completeOnboarding) profile.onboardingCompletedAt = "2027-02-01T10:00:00Z";
      }
      return {
        ...profile,
        preview: {
          userId: 7,
          displayName: `Noa${surname()}`,
          roleName: "Hacker",
          projects: profile.showProject ? [{ kind: "project", id: 1, name: "Faro" }] : [],
          challenges: [],
          socials: profile.socials,
          cvUrl: null,
        },
      };
    case "/api/me/helper-profile":
      if (body) {
        // H61: the server shares the public profile when the help desk one is published.
        if (body.published && !helper.published) profile.directoryVisible = true;
        const topics = body.topicIds.map((id: number) => ({ id, name: "Docker" }));
        helper = { ...helper, published: body.published, topics };
      }
      return helper;
    case "/api/me/helper-profile/availability":
      helper = { ...helper, availability: body.intervals };
      return helper;
    case "/api/me/mentor-profile":
      if (body) mentorPublished = body.published;
      return { eligible: true, published: mentorPublished };
    case "/api/me/discord":
      return { canLink: false, username: null };
    case "/api/me/github":
      return { configured: false, login: null };
    default:
      return {};
  }
}

const writes = () =>
  mockApiFetch.mock.calls
    .filter(([, init]) => init?.method)
    .map(([path, init]) => [path.replace("/api/me/", ""), JSON.parse(init.body)]);
const written = (path: string) =>
  writes()
    .filter(([to]) => to === path)
    .map(([, body]) => body);

beforeEach(() => {
  mockStorage.clear();
  mockPush.mockReset();
  mockMe = { id: 7, name: "Noa", surname: "Costa", image: null, attendanceKind: "participant" };
  mockPhoto = undefined;
  offline = false;
  mentorPublished = false;
  profile = {
    directoryVisible: false,
    showSurname: false,
    showPhoto: false,
    showProject: true,
    showGithub: true,
    showDiscord: false,
    headline: null,
    locationNote: "Row 4",
    bio: null,
    socials: [],
    shareCv: false,
    cv: null,
    consentedAt: null,
  };
  helper = {
    eligible: true,
    published: false,
    topics: [],
    availability: [],
    suggestedInterval: null,
  };
  mockApiFetch
    .mockReset()
    .mockImplementation(async (path: string, init?: { method?: string; body?: string }) =>
      answer(path, init),
    );
});

const onDone = jest.fn();
beforeEach(() => onDone.mockReset());

let rerender: () => void;
function Page({ step, optOut }: { step: OnboardingStep; optOut: boolean }) {
  rerender = useReducer((count: number) => count + 1, 0)[1];
  const [forward, turn] = useState(true);
  const [decided] = useState(() => new Map<OnboardingStep, OnboardingStatus>());
  const page: ComponentProps<typeof PageContext.Provider>["value"] = {
    wash: "talk",
    mentorOptOut: optOut,
    deferrable: new Set([step]),
    dragging: false,
    decided,
    forward,
    turn,
    back: jest.fn(),
    symbol: "person.2",
    title: "",
    progress: null,
  };
  const Step = step === "networking" ? NetworkingStep : MentorStep;
  return (
    <PageContext.Provider value={page}>
      <Step onDone={onDone} />
    </PageContext.Provider>
  );
}
const open = (step: OnboardingStep, { optOut = true } = {}) =>
  renderMobile(<Page step={step} optOut={optOut} />);
const press = async (label: string) => fireEvent.press(await screen.findByLabelText(label));
const type = async (label: string, text: string) =>
  fireEvent.changeText(await screen.findByLabelText(label), text);
const choose = async (label: string) => {
  await press(label);
  await press("Continue");
};
const title = (text: string) => screen.findByRole("header", { name: text });
const done = () => waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));

describe("sharing the profile, step by step (H55)", () => {
  const toLast = async () => {
    await title("How do you want people to see you?");
    await press("Continue");
    for (const heading of [
      "What do you do?",
      "Say something about yourself",
      "Where can people write to you?",
    ]) {
      await title(heading);
      await press("Skip");
    }
    await title("Before you share");
  };

  it("shares nothing with Not now", async () => {
    await open("networking");
    await title("Do you want to share your profile?");
    await choose("Not now");
    await done();
    expect(profile.directoryVisible).toBe(false);
    expect(written("public-profile")).toEqual([
      expect.objectContaining({ directoryVisible: false, completeOnboarding: true }),
    ]);
    expect(written("onboarding/networking")).toEqual([{ action: "decline" }]);
  });

  it("asks one thing per page and never opens the editor", async () => {
    await open("networking");
    await choose("Yes");
    await toLast();
    expect(mockPush).not.toHaveBeenCalled();
    expect(writes()).toEqual([]);
  });

  it("saves only its own field on each page, hidden", async () => {
    await open("networking");
    await choose("Yes");
    await press("Full surname, Hidden");
    await press("Continue");
    await type("What you do", "Design student");
    // Changed elsewhere meanwhile: this page has no say in it.
    profile.bio = "From the web";
    await press("Continue");
    await title("Say something about yourself");
    expect(written("public-profile")).toEqual([
      expect.objectContaining({ showSurname: true, headline: null, directoryVisible: false }),
      expect.objectContaining({
        showSurname: true,
        headline: "Design student",
        bio: "From the web",
        locationNote: "Row 4",
        directoryVisible: false,
      }),
    ]);
  });

  it("goes back without losing what was typed", async () => {
    await open("networking");
    await choose("Yes");
    await press("Continue");
    await type("What you do", "Design student");
    await press("Back");
    await title("How do you want people to see you?");
    await press("Continue");
    expect((await screen.findByLabelText("What you do")).props.value).toBe("Design student");
  });

  it("publishes only with the last page's button, which says what sharing means", async () => {
    await open("networking");
    await choose("Yes");
    await toLast();
    for (const fact of [
      /both appear in each other's contacts/,
      /a dot in the connections graph.*Your name may show.*can be photographed/,
      /project gallery names you/,
      /Stop sharing whenever you want.*leaves the graph and the gallery/,
    ])
      expect(screen.getByText(fact)).toBeTruthy();
    await title("This is how people will see you");
    expect(screen.getByText("Noa C.")).toBeTruthy();
    expect(screen.getByText("Faro")).toBeTruthy();
    expect(profile.directoryVisible).toBe(false);
    await press("Share my profile");
    await done();
    expect(profile.directoryVisible).toBe(true);
    expect(written("onboarding/networking")).toEqual([{ action: "complete" }]);
  });

  it("leaves the project gallery out for somebody who does not compete (H18)", async () => {
    mockMe.attendanceKind = "guest";
    await open("networking");
    await choose("Yes");
    await toLast();
    expect(screen.queryByText(/project gallery names you/)).toBeNull();
  });

  it("publishes nothing when left halfway, and comes back to the same page filled in", async () => {
    const view = await open("networking");
    await choose("Yes");
    await press("Continue");
    await type("What you do", "Design student");
    await press("Continue");
    await title("Say something about yourself");
    await view.unmount();
    expect(profile.directoryVisible).toBe(false);
    expect(written("onboarding/networking")).toEqual([]);

    await open("networking");
    await title("Say something about yourself");
    await press("Back");
    expect((await screen.findByLabelText("What you do")).props.value).toBe("Design student");
  });

  it("keeps what is being typed with Remind me later", async () => {
    await open("networking");
    await choose("Yes");
    await press("Continue");
    await type("What you do", "Design student");
    await press("Remind me later");
    await done();
    expect(profile).toMatchObject({ headline: "Design student", directoryVisible: false });
    expect(written("onboarding/networking")).toEqual([{ action: "defer" }]);
  });

  it("shows what was already filled in, and offers Continue instead of Skip", async () => {
    profile.headline = "Nurse";
    await open("networking");
    await choose("Yes");
    await press("Continue");
    expect((await screen.findByLabelText("What you do")).props.value).toBe("Nurse");
    expect(screen.queryByLabelText("Skip")).toBeNull();
  });

  it("stays on the page with the text when it cannot be saved", async () => {
    await open("networking");
    await choose("Yes");
    await press("Continue");
    await type("What you do", "Design student");
    offline = true;
    await press("Continue");
    expect(await screen.findByText("Offline mode")).toBeTruthy();
    expect(screen.getByLabelText("What you do").props.value).toBe("Design student");
    offline = false;
    await press("Continue");
    await title("Say something about yourself");
    expect(profile.headline).toBe("Design student");
  });

  it("does not go on with a link the server would refuse", async () => {
    profile.socials = [{ kind: "website", url: "not a link" }];
    mockStorage.set("hackos:onboarding:7:networking", "link");
    await open("networking");
    await title("Where can people write to you?");
    await press("Continue");
    expect(screen.queryByText("Before you share")).toBeNull();
    expect(writes()).toEqual([]);
  });

  describe("the photo", () => {
    const PHOTO = "/api/users/7/photo?v=1";
    const eyes = () => screen.getAllByRole("switch").map((eye) => eye.props.accessibilityLabel);
    const drawn = () => screen.getByTestId("share-avatar").props.accessibilityHint;
    const openNamePage = async () => {
      await open("networking");
      await choose("Yes");
      await title("How do you want people to see you?");
    };

    it("has no eye without one", async () => {
      await openNamePage();
      expect(eyes()).toEqual(["Full surname, Hidden", "Project and challenges, Visible"]);
      expect(drawn()).toBe("default");
    });

    it("comes first, and the card draws only what others would see", async () => {
      mockMe.image = PHOTO;
      await openNamePage();
      expect(eyes()[0]).toBe("Photo, Hidden");
      expect(drawn()).toBe("default");
      await press("Photo, Hidden");
      expect(drawn()).toBe(PHOTO);
      await press("Photo, Visible");
      expect(drawn()).toBe("default");
      await press("Photo, Hidden");
      await press("Continue");
      await title("What do you do?");
      expect(profile).toMatchObject({ showPhoto: true, directoryVisible: false });
    });

    it("shows its eye, open, when added there, and loses it when removed", async () => {
      await openNamePage();
      expect(mockPhoto?.savesSwitch).toBe(true);
      const setImage = async (image: string | null) => {
        mockMe = { ...mockMe, image };
        await act(async () => rerender());
      };
      await act(async () => mockPhoto?.onShown());
      await setImage(PHOTO);
      expect(eyes()[0]).toBe("Photo, Visible");
      expect(drawn()).toBe(PHOTO);
      expect(writes()).toEqual([]);
      await setImage(null);
      expect(eyes()[0]).toBe("Full surname, Hidden");
    });
  });

  // H61, H63: the help desk shows the whole profile, whether or not it is shared.
  describe("for somebody whom only teams see, at the help desk", () => {
    beforeEach(() => {
      helper.published = true;
      profile.headline = "Nurse";
    });

    it("shows teams no answer until the last page", async () => {
      await open("networking");
      await title("Do you want to share your profile?");
      expect(screen.getByText(/What teams see at the help desk doesn't change/)).toBeTruthy();
      await choose("Yes");
      await press("Full surname, Hidden");
      await press("Continue");
      await type("What you do", "Doctor");
      await press("Continue");
      await title("Say something about yourself");
      expect(writes()).toEqual([]);
      await press("Skip");
      await press("Skip");
      await title("Before you share");
      expect(writes()).toEqual([]);
      await press("Share my profile");
      await done();
      expect(profile).toMatchObject({
        directoryVisible: true,
        headline: "Doctor",
        showSurname: true,
      });
    });

    it("says that teams still see them with Not now, and changes nothing they see", async () => {
      await open("networking");
      expect(await screen.findByText(/Teams still see you at the help desk/)).toBeTruthy();
      await choose("Not now");
      await done();
      expect(helper.published).toBe(true);
      expect(profile).toMatchObject({ directoryVisible: false, headline: "Nurse" });
    });

    it("keeps an answer back when the help desk profile was published halfway", async () => {
      helper.published = false;
      await open("networking");
      await choose("Yes");
      await press("Continue");
      await type("What you do", "Doctor");
      helper.published = true;
      await press("Continue");
      await title("Say something about yourself");
      expect(profile.headline).toBe("Nurse");
      expect(writes()).toEqual([]);
    });

    it("does not swap a photo that teams already see", async () => {
      mockMe.image = "/api/users/7/photo?v=1";
      profile.showPhoto = true;
      await open("networking");
      await choose("Yes");
      await screen.findByLabelText("Photo, Visible");
      expect(mockPhoto).toBeUndefined();
    });
  });

  describe("for somebody who already shares it", () => {
    beforeEach(() => {
      profile.directoryVisible = true;
      profile.headline = "Nurse";
    });

    it("leaves it shared and untouched", async () => {
      await open("networking");
      await title("You already share your profile");
      expect(screen.queryByLabelText("Not now")).toBeNull();
      await choose("Leave it as it is");
      await done();
      expect(profile.directoryVisible).toBe(true);
      expect(written("public-profile")).toEqual([]);
      expect(written("onboarding/networking")).toEqual([{ action: "complete" }]);
    });

    it("shows no change to anyone until the last page saves them all", async () => {
      await open("networking");
      await choose("Go through it");
      await press("Full surname, Hidden");
      await press("Continue");
      await type("What you do", "Doctor");
      await press("Continue");
      await press("Skip");
      await press("Skip");
      await title("This is how people see you once you save");
      expect(screen.getByText("Doctor")).toBeTruthy();
      expect(written("public-profile")).toEqual([]);
      expect(screen.queryByText(/can be photographed/)).toBeNull();
      await press("Save changes");
      await done();
      expect(profile).toMatchObject({
        directoryVisible: true,
        headline: "Doctor",
        showSurname: true,
      });
    });

    it("does not hide a profile shared on the web while the question was open", async () => {
      profile.directoryVisible = false;
      await open("networking");
      await press("Not now");
      profile.directoryVisible = true;
      await press("Continue");
      await title("You already share your profile");
      expect(profile.directoryVisible).toBe(true);
      expect(writes()).toEqual([]);
      expect(onDone).not.toHaveBeenCalled();
    });

    it("does not publish an answer when it was shared on the web halfway", async () => {
      profile.directoryVisible = false;
      await open("networking");
      await choose("Yes");
      await press("Continue");
      await type("What you do", "Doctor");
      profile.directoryVisible = true;
      await press("Continue");
      await title("Say something about yourself");
      expect(profile).toMatchObject({ directoryVisible: true, headline: "Nurse" });
      expect(writes()).toEqual([]);
    });
  });
});

describe("offering help as a mentor, step by step (H61)", () => {
  const HOURS = [{ startsAt: "2027-02-26T18:00:00Z", endsAt: "2027-02-26T20:00:00Z" }];
  const toLast = async (last = "Before you offer help") => {
    await choose("Yes, I want to help");
    await title("What can you help with?");
    await press("Skip");
    await title("When can you help?");
    await press("Skip");
    await title(last);
  };

  it("offers nothing to teams when it is turned down", async () => {
    await open("mentor_profile");
    await choose("I can't help");
    await done();
    expect(writes()).toEqual([["onboarding/mentor_profile", { action: "decline" }]]);
  });

  it("publishes both profiles only with the last button, saying the profile is shared too", async () => {
    await open("mentor_profile");
    await toLast();
    expect(writes()).toEqual([]);
    expect(screen.getByText(/Your profile is shared too/)).toBeTruthy();
    expect(screen.getByText(/can be photographed/)).toBeTruthy();
    await press("Join the support team");
    await done();
    expect(writes()).toEqual([
      ["helper-profile", { published: true, topicIds: [] }],
      ["mentor-profile", { published: true }],
      ["onboarding/mentor_profile", { action: "complete" }],
    ]);
  });

  it("says nothing about sharing to somebody who already shares the profile", async () => {
    profile.directoryVisible = true;
    await open("mentor_profile");
    await toLast("This is how teams will see you");
    expect(screen.queryByText(/Your profile is shared too/)).toBeNull();
  });

  it("asks nothing about the public profile, and does not need it", async () => {
    await open("mentor_profile");
    await toLast();
    expect(screen.queryByLabelText("What you do")).toBeNull();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("comes back to the page where it was left", async () => {
    helper.topics = [{ id: 4, name: "Docker" }];
    const view = await open("mentor_profile");
    await choose("Yes, I want to help");
    await press("Continue");
    await title("When can you help?");
    await view.unmount();
    expect(helper.published).toBe(false);
    await open("mentor_profile");
    await title("When can you help?");
  });

  it("gives an accepted mentor only the one answer", async () => {
    await open("mentor_profile", { optOut: false });
    await title("Do you want to join the support team?");
    expect(screen.queryByLabelText("I can't help")).toBeNull();
    await press("Continue");
    await title("What can you help with?");
  });

  it("leaves somebody who already offers help as they were", async () => {
    helper = { ...helper, published: true, availability: HOURS };
    await open("mentor_profile");
    await title("You are already in the support team");
    await choose("Leave it as it is");
    await done();
    expect(helper).toMatchObject({ published: true, availability: HOURS });
    expect(writes()).toEqual([
      ["mentor-profile", { published: true }],
      ["onboarding/mentor_profile", { action: "complete" }],
    ]);
  });
});
