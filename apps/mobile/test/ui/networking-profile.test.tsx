import {
  act,
  fireEvent,
  screen,
  waitFor as waitForSoon,
  within,
} from "@testing-library/react-native";
import { Alert, Linking, StyleSheet } from "react-native";

/** Edits save themselves a moment after the last one. */
const waitFor = (check: () => void) => waitForSoon(check, { timeout: 4000 });

const mockApiFetch = jest.fn();
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockRouter = { push: mockPush, back: mockBack };
const mockPickDocument = jest.fn();
const mockHeaderOptions = jest.fn();
const mockDraftGuard = jest.fn();
jest.mock("@/lib/use-help-draft-guard", () => ({
  useHelpDraftGuard: (dirty: boolean, busy: boolean) => mockDraftGuard(dirty, busy),
}));
let mockNativeHeader = false;
jest.mock("@/components/glass-view", () => ({
  GlassView: ({ children }: { children?: unknown }) => children,
  isRealLiquidGlassAvailable: () => mockNativeHeader,
}));
jest.mock("@/components/person-profile-screen", () => ({
  PersonProfileScreen: ({ preview }: { preview: { person: { headline: string | null } } }) =>
    require("react").createElement(require("react-native").View, {
      testID: "scanned-profile",
      accessibilityHint: preview.person.headline ?? "",
    }),
}));
jest.mock("expo-router/stack", () => {
  const ReactLib = require("react");
  const { View, Pressable } = require("react-native");
  const Toolbar = ({ children, placement }: { children: unknown; placement: string }) =>
    ReactLib.createElement(View, { testID: `native-toolbar-${placement}` }, children);
  Toolbar.Button = (props: object) =>
    ReactLib.createElement(Pressable, { ...props, accessibilityRole: "button" });
  return {
    __esModule: true,
    default: {
      Screen: ({ options }: { options: object }) => {
        mockHeaderOptions(options);
        return null;
      },
      Toolbar,
    },
  };
});

jest.mock("expo-file-system", () => ({
  File: class extends Blob {
    constructor() {
      super(["x"]);
    }
  },
}));
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
  useIsFocused: () => true,
  useRouter: () => mockRouter,
}));
// The help desk section (H61) has its own requests and tests; here it stays out of the call counts.
jest.mock("@/components/help-desk/helper-profile-section", () => ({
  HelperProfileSection: () => null,
}));
jest.mock("@/lib/api", () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
  getCurrentSessionCookie: () => "",
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));
jest.mock("@/lib/env", () => ({ API_URL: "https://api.test" }));
jest.mock("expo-document-picker", () => ({
  getDocumentAsync: (...args: unknown[]) => mockPickDocument(...args),
}));
jest.mock("@/components/cv-viewer", () => ({
  useCvViewer: () => ({ open: jest.fn(), opening: false, viewer: null }),
}));
jest.mock("@/components/person-avatar", () => ({ PersonAvatar: () => null }));
jest.mock("@/lib/haptics", () => require("./haptics-mock").hapticsMock());
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#000000" }) }));
jest.mock("@/components/native-ui", () => {
  const ReactLib = require("react");
  const Native = require("react-native");
  const box = ({ children }: { children?: unknown }) =>
    ReactLib.createElement(Native.View, null, children);
  return {
    AppSwitch: (props: object) => ReactLib.createElement(Native.Switch, props),
    ActionButton: ({
      accessibilityLabel,
      label,
      onPress,
    }: {
      accessibilityLabel?: string;
      label: string;
      onPress: () => void;
    }) =>
      ReactLib.createElement(
        Native.Pressable,
        {
          accessibilityLabel: accessibilityLabel ?? label,
          accessibilityRole: "button",
          onPress,
        },
        ReactLib.createElement(Native.Text, null, label),
      ),
    FloatingGlassButton: ({
      accessibilityLabel,
      disabled,
      onPress,
      top,
    }: {
      top: number;
      accessibilityLabel: string;
      disabled?: boolean;
      onPress: () => void;
    }) =>
      ReactLib.createElement(Native.Pressable, {
        accessibilityLabel,
        accessibilityRole: "button",
        disabled,
        onPress,
        style: { top },
      }),
    Section: box,
    Separator: () => null,
    ToggleRow: ({
      label,
      value,
      onChange,
    }: {
      label: string;
      value: boolean;
      onChange: (value: boolean) => void;
    }) =>
      ReactLib.createElement(Native.Switch, {
        accessibilityLabel: label,
        onValueChange: onChange,
        value,
      }),
  };
});
jest.mock("@/components/RequestFeedback", () => ({ RequestFeedback: () => null }));
let mockAttendance: string | null = null;
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({
    me: {
      name: "Ada",
      surname: "Lovelace",
      email: "ada@example.com",
      image: null,
      attendanceKind: mockAttendance,
    },
  }),
}));
// The native menu: its actions render as menu items next to the trigger.
jest.mock("@/components/app-menu", () => {
  const ReactLib = require("react");
  const Native = jest.requireActual("react-native");
  return {
    ...jest.requireActual("@/components/app-menu"),
    MenuView: ({
      actions,
      children,
      onPressAction,
    }: {
      actions: { id: string; title: string; subactions?: { id: string; title: string }[] }[];
      children: unknown;
      onPressAction: (event: { nativeEvent: { event: string } }) => void;
    }) =>
      ReactLib.createElement(
        Native.View,
        null,
        children,
        actions
          .flatMap((action) => action.subactions ?? [action])
          .map(({ id, title }) =>
            ReactLib.createElement(Native.Pressable, {
              key: id,
              accessibilityRole: "menuitem",
              accessibilityLabel: title,
              onPress: () => onPressAction({ nativeEvent: { event: id } }),
            }),
          ),
      ),
  };
});
let mockPhotoEditor: { onShown: () => void; onBusyChange: (busy: boolean) => void } | null = null;
// The photo control has its own tests (profile-photo-menu.test.tsx).
jest.mock("@/components/profile-photo-menu", () => {
  const Native = require("react-native");
  const ReactLib = require("react");
  return {
    ProfilePhotoMenu: ({
      name,
      publicProfile,
    }: {
      name: string;
      publicProfile: { onShown: () => void; onBusyChange: (busy: boolean) => void };
    }) => {
      mockPhotoEditor = publicProfile;
      return ReactLib.createElement(Native.View, { accessibilityLabel: `photo-menu:${name}` });
    },
  };
});
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
const mockFetchGithubAccount = jest.fn();
const mockLinkGithubAccount = jest.fn();
const mockFetchDiscordAccount = jest.fn();
const mockLinkDiscordAccount = jest.fn();
const mockUnlinkDiscordAccount = jest.fn();
const mockUnlinkGithubAccount = jest.fn();
jest.mock("@/lib/discord", () => ({
  fetchDiscordAccount: () => mockFetchDiscordAccount(),
  linkDiscordAccount: () => mockLinkDiscordAccount(),
  unlinkDiscordAccount: () => mockUnlinkDiscordAccount(),
}));
jest.mock("@/lib/github", () => ({
  fetchGithubAccount: () => mockFetchGithubAccount(),
  linkGithubAccount: (selectAccount: boolean) => mockLinkGithubAccount(selectAccount),
  unlinkGithubAccount: () => mockUnlinkGithubAccount(),
}));

import { IMMERSIVE_HEADER_BAND } from "@/components/form-card";
import NetworkingProfileScreen from "@/components/networking-profile-screen";
import { pressed } from "@/theme/tokens";
import NetworkingProfileRoute from "../../app/networking-profile";
import { renderMobile } from "./render";

const profile = {
  directoryVisible: false,
  showSurname: false,
  showPhoto: false,
  showProject: true,
  showGithub: true,
  showDiscord: false,
  headline: null,
  locationNote: null,
  bio: null,
  socials: [],
  shareCv: false,
  cv: null,
  consentedAt: null,
  preview: {
    userId: 1,
    displayName: "Ada L.",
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
const shared = {
  ...profile,
  directoryVisible: true,
  headline: "Robots",
  consentedAt: "2026-10-10T10:00:00.000Z",
  preview: { ...profile.preview, headline: "Robots" },
};
const withUploadedCv = {
  ...shared,
  shareCv: true,
  cv: { filename: "ada.pdf", source: "upload" as const },
  preview: { ...shared.preview, cvUrl: "/api/me/public-profile/cv" },
};
const withApplicationCv = {
  ...withUploadedCv,
  cv: { filename: "app.pdf", source: "application" as const },
};

const tileOpacity = (name: string) =>
  opacityOf(within(screen.getByRole("button", { name })).getByTestId("tile-surface"));

function opacityOf(element: { props: { style?: unknown } }): number | undefined {
  return (StyleSheet.flatten(element.props.style as object) as { opacity?: number })?.opacity;
}

beforeEach(() => {
  mockNativeHeader = false;
  mockHeaderOptions.mockReset();
  mockApiFetch.mockReset();
  mockFetchGithubAccount.mockReset().mockResolvedValue({ configured: true, login: null });
  mockLinkGithubAccount.mockReset();
  mockFetchDiscordAccount.mockReset().mockResolvedValue({ canLink: false, username: null });
  mockLinkDiscordAccount.mockReset();
  mockUnlinkDiscordAccount.mockReset();
  mockUnlinkGithubAccount.mockReset();
  mockPush.mockReset();
  mockBack.mockReset();
  mockPickDocument.mockReset();
});

describe("NetworkingProfileScreen", () => {
  it("starts in edit mode while nothing is shared, with the photo control", async () => {
    mockApiFetch.mockResolvedValueOnce(profile);
    await renderMobile(<NetworkingProfileScreen />);
    expect(await screen.findByLabelText("photo-menu:Ada Lovelace")).toBeTruthy();
    expect(screen.getByLabelText("publicProfileHeadlineWork")).toBeTruthy();
    expect(screen.getByRole("switch", { name: /^publicProfileShowProject/ })).toBeTruthy();
  });

  it("asks someone who is not competing what they do, with no project to show", async () => {
    mockAttendance = "sponsor";
    mockApiFetch.mockResolvedValueOnce(profile);
    await renderMobile(<NetworkingProfileScreen />);
    expect(await screen.findByLabelText("publicProfileHeadlineWork")).toBeTruthy();
    expect(screen.queryByRole("switch", { name: /^publicProfileShowProject/ })).toBeNull();
    mockAttendance = null;
  });

  it("edits in place, greys the CV when its eye is closed and saves shareCv false", async () => {
    mockApiFetch.mockResolvedValueOnce(withUploadedCv).mockResolvedValueOnce({
      ...withUploadedCv,
      shareCv: false,
      preview: { ...withUploadedCv.preview, cvUrl: null },
    });
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("publicProfileHeadlineWork");
    const eye = screen.getByRole("switch", { name: /^directoryCv, / });
    expect(eye.props.accessibilityState.checked).toBe(true);
    expect(tileOpacity("directoryCv")).toBe(1);

    await fireEvent.press(eye);
    expect(
      screen.getByRole("switch", { name: /^directoryCv, / }).props.accessibilityState.checked,
    ).toBe(false);
    expect(tileOpacity("directoryCv")).toBe(pressed.disabledOpacity);

    await fireEvent.changeText(screen.getByLabelText("publicProfileHeadlineWork"), " Rovers ");
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(2));
    const [path, init] = mockApiFetch.mock.calls[1];
    expect(path).toBe("/api/me/public-profile");
    expect(init.method).toBe("PUT");
    expect(init.headers["Idempotency-Key"]).toBeTruthy();
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ shareCv: false, headline: "Rovers", directoryVisible: true });
    expect(body.socials).toEqual([]);
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("adds a link alongside linked GitHub, saves it and keeps editing the stored one (#935)", async () => {
    const github = { kind: "github", url: "https://github.com/ada" };
    const link = { kind: "website", url: "https://ada.example/" };
    mockFetchGithubAccount.mockResolvedValue({ configured: true, login: "ada" });
    mockApiFetch
      .mockResolvedValueOnce({ ...shared, preview: { ...shared.preview, socials: [github] } })
      .mockResolvedValueOnce({
        ...shared,
        socials: [link],
        preview: { ...shared.preview, socials: [link, github] },
      });
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("publicProfileHeadlineWork");
    await fireEvent.press(screen.getByRole("button", { name: "networkingLinkAdd" }));
    expect(screen.getByLabelText("networkingLinkUrl 1")).toBeTruthy();
    await fireEvent.changeText(
      screen.getByLabelText("networkingLinkUrl 1"),
      "https://www.linkedin.com/in/ada",
    );
    expect(screen.getByLabelText("networkingLinkUrl 1").props.value).toBe("ada");
    await fireEvent.press(screen.getByRole("menuitem", { name: "Instagram" }));
    expect(screen.getByLabelText("networkingLinkUrl 1").props.value).toBe("ada");
    await fireEvent.changeText(screen.getByLabelText("networkingLinkUrl 1"), "@lovelace");
    await fireEvent.press(screen.getByRole("menuitem", { name: "LinkedIn" }));
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(2));
    expect(JSON.parse(mockApiFetch.mock.calls[1][1].body).socials).toEqual([
      { kind: "linkedin", url: "https://linkedin.com/in/lovelace" },
    ]);
    expect(screen.getByLabelText("networkingLinkUrl 1").props.value).toBe("lovelace");
    await fireEvent.press(screen.getByRole("menuitem", { name: "remove" }));
    expect(screen.queryByLabelText("networkingLinkUrl 1")).toBeNull();
  });

  it("hides linked GitHub with its eye and saves showGithub (#934)", async () => {
    mockFetchGithubAccount.mockResolvedValue({ configured: true, login: "ada" });
    mockApiFetch.mockResolvedValueOnce(shared).mockResolvedValueOnce(shared);
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("publicProfileHeadlineWork");
    expect(await screen.findByText("ada")).toBeTruthy();
    await fireEvent.press(screen.getByRole("switch", { name: /^GitHub, / }));
    expect(opacityOf(screen.getByText("ada"))).toBe(0.4);
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(2));
    expect(JSON.parse(mockApiFetch.mock.calls[1][1].body).showGithub).toBe(false);
  });

  it("links GitHub when none is linked and another account from the menu (#934)", async () => {
    mockApiFetch.mockResolvedValueOnce(shared);
    mockLinkGithubAccount.mockResolvedValue(true);
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("publicProfileHeadlineWork");
    mockFetchGithubAccount.mockResolvedValue({ configured: true, login: "ada" });
    await fireEvent.press(await screen.findByRole("button", { name: "networkingAccountLink" }));
    expect(mockLinkGithubAccount).toHaveBeenCalledWith(false);
    expect(await screen.findByRole("button", { name: "GitHub, ada" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("menuitem", { name: "githubLinkAnother" }));
    expect(mockLinkGithubAccount).toHaveBeenLastCalledWith(true);
  });

  it("hides and shows linked GitHub from its menu (#934)", async () => {
    mockFetchGithubAccount.mockResolvedValue({ configured: true, login: "ada" });
    mockApiFetch.mockResolvedValueOnce(shared);
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("publicProfileHeadlineWork");
    expect(await screen.findByText("ada")).toBeTruthy();
    await fireEvent.press(screen.getByRole("menuitem", { name: "networkingAccountHide" }));
    expect(opacityOf(screen.getByText("ada"))).toBe(0.4);
    await fireEvent.press(screen.getByRole("menuitem", { name: "networkingAccountShow" }));
    expect(opacityOf(screen.getByText("ada"))).toBe(1);
  });

  it("links Discord, hidden until its eye opens, and opens it there (#935)", async () => {
    const profileUrl = "https://discord.com/users/500000000000000001";
    mockFetchGithubAccount.mockResolvedValue({ configured: false, login: null });
    mockFetchDiscordAccount.mockResolvedValue({ canLink: true, username: null });
    mockLinkDiscordAccount.mockResolvedValue(true);
    mockApiFetch.mockResolvedValueOnce(shared).mockResolvedValueOnce(shared);
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("publicProfileHeadlineWork");
    mockFetchDiscordAccount.mockResolvedValue({ canLink: true, username: "ada", profileUrl });
    await fireEvent.press(await screen.findByRole("button", { name: "networkingAccountLink" }));
    expect(await screen.findByRole("button", { name: "Discord, ada" })).toBeTruthy();
    expect(opacityOf(screen.getByText("ada"))).toBe(0.4);

    const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
    await fireEvent.press(screen.getByRole("menuitem", { name: "networkingAccountOpen" }));
    expect(open).toHaveBeenCalledWith(profileUrl);
    await fireEvent.press(screen.getByRole("menuitem", { name: "networkingAccountShow" }));
    expect(opacityOf(screen.getByText("ada"))).toBe(1);
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(2));
    expect(JSON.parse(mockApiFetch.mock.calls[1][1].body).showDiscord).toBe(true);

    mockFetchDiscordAccount.mockResolvedValue({ canLink: true, username: "lovelace", profileUrl });
    await fireEvent.press(screen.getByRole("menuitem", { name: "githubLinkAnother" }));
    expect(opacityOf(await screen.findByText("lovelace"))).toBe(0.4);
  });

  it("unlinks Discord, which can be linked again, and stops showing it (#935)", async () => {
    const profileUrl = "https://discord.com/users/500000000000000001";
    mockFetchGithubAccount.mockResolvedValue({ configured: false, login: null });
    mockFetchDiscordAccount.mockResolvedValue({ canLink: true, username: "ada", profileUrl });
    mockUnlinkDiscordAccount.mockResolvedValue({ canLink: true, username: null });
    const visible = { ...shared, showDiscord: true };
    mockApiFetch.mockResolvedValueOnce(visible).mockResolvedValueOnce(visible);
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByText("ada");
    mockFetchDiscordAccount.mockResolvedValue({ canLink: true, username: null });
    await fireEvent.press(screen.getByRole("menuitem", { name: "networkingAccountUnlink" }));
    expect(await screen.findByRole("button", { name: "networkingAccountLink" })).toBeTruthy();
    expect(screen.queryByText("ada")).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("publicProfileHeadlineWork"), "Compilers");
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(2));
    expect(JSON.parse(mockApiFetch.mock.calls[1][1].body).showDiscord).toBe(false);
  });

  it("keeps the account when unlinking GitHub fails (#934)", async () => {
    mockFetchGithubAccount.mockResolvedValue({ configured: true, login: "ada" });
    mockUnlinkGithubAccount.mockRejectedValue(new Error("offline"));
    mockApiFetch.mockResolvedValueOnce(shared);
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByText("ada");
    await fireEvent.press(screen.getByRole("menuitem", { name: "networkingAccountUnlink" }));
    await waitFor(() => expect(mockUnlinkGithubAccount).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("ada")).toBeTruthy();
  });

  it("links GitHub from a new row's network menu (#934)", async () => {
    mockFetchGithubAccount.mockResolvedValue({ configured: true, login: null });
    mockApiFetch.mockResolvedValueOnce(shared);
    mockLinkGithubAccount.mockResolvedValue(true);
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("publicProfileHeadlineWork");
    await fireEvent.press(await screen.findByRole("button", { name: "networkingLinkAdd" }));
    await fireEvent.press(screen.getByRole("menuitem", { name: "GitHub" }));
    expect(mockLinkGithubAccount).toHaveBeenCalledWith(false);
    // The empty row was only a way in to the account link.
    expect(screen.queryByLabelText("networkingLinkUrl 1")).toBeNull();
  });

  it("recovers from a failed GitHub link (#934)", async () => {
    mockApiFetch.mockResolvedValueOnce(shared);
    mockLinkGithubAccount.mockRejectedValue(new Error("denied"));
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("publicProfileHeadlineWork");
    await fireEvent.press(await screen.findByRole("button", { name: "networkingAccountLink" }));
    expect(mockLinkGithubAccount).toHaveBeenCalledWith(false);
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "networkingAccountLink" }).props.accessibilityState
          ?.disabled,
      ).toBeFalsy(),
    );
  });

  it("keeps a blank row when another field changes and omits it from save (#935)", async () => {
    mockApiFetch.mockResolvedValueOnce(profile).mockResolvedValueOnce(shared);
    await renderMobile(<NetworkingProfileScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "networkingLinkAdd" }));
    await fireEvent.changeText(screen.getByLabelText("publicProfileHeadlineWork"), "Robots");
    expect(screen.getByLabelText("networkingLinkUrl 1")).toBeTruthy();
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(2));
    expect(JSON.parse(mockApiFetch.mock.calls[1][1].body).socials).toEqual([]);
  });

  it("limits links to six and retains edits after a failed save (#935)", async () => {
    mockApiFetch
      .mockResolvedValueOnce({
        ...profile,
        socials: Array.from({ length: 6 }, (_, i) => ({
          kind: "website",
          url: `https://site${i}.example/`,
        })),
      })
      .mockRejectedValueOnce(new Error("invalid link"));
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("networkingLinkUrl 6");
    expect(screen.queryByRole("button", { name: "networkingLinkAdd" })).toBeNull();
    await fireEvent.changeText(
      screen.getByLabelText("networkingLinkUrl 1"),
      "http://invalid.example",
    );
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("networkingLinkUrl 1").props.value).toBe("http://invalid.example");
    // The address the server would refuse stays on its row, marked, and does not hold back the rest.
    expect(screen.getByText("networkingLinkInvalid")).toBeTruthy();
    expect(JSON.parse(mockApiFetch.mock.calls[1][1].body).socials).toHaveLength(5);
    // The sixth row's menu: its Remove is the last one rendered.
    await fireEvent.press(screen.getAllByRole("menuitem", { name: "remove" }).at(-1)!);
    expect(screen.getByRole("button", { name: "networkingLinkAdd" })).toBeTruthy();
  });

  it("keeps hidden photo and surname on screen while editing", async () => {
    mockApiFetch.mockResolvedValueOnce(shared);
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("publicProfileHeadlineWork");
    const photoEye = screen.getByRole("switch", { name: /^networkingShowPhoto, / });
    expect(photoEye.props.accessibilityState.checked).toBe(false);
    expect(screen.getByLabelText("photo-menu:Ada Lovelace")).toBeTruthy();
    expect(screen.getByText("Ada L.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("switch", { name: /^networkingShowSurname, / }));
    expect(screen.getByText("Ada Lovelace")).toBeTruthy();
  });

  it("opens the photo's eye after an upload and keeps the rest as a draft (#934)", async () => {
    mockApiFetch.mockResolvedValue(profile);
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("publicProfileHeadlineWork");
    const eye = () => screen.getByRole("switch", { name: /^networkingShowPhoto, / });

    await act(async () => mockPhotoEditor?.onShown());
    expect(eye().props.accessibilityState.checked).toBe(true);
    // Already stored with the upload: nothing is left to save, and nothing else was shared.
    expect(screen.getByLabelText(/^publicProfileVisible, /).props.value).toBe(false);
    expect(mockApiFetch).toHaveBeenCalledTimes(1);

    await act(async () => mockPhotoEditor?.onBusyChange(true));
    await fireEvent.changeText(screen.getByLabelText("publicProfileHeadlineWork"), "Rovers");
    // The save waits for the upload, and so does leaving.
    expect(mockDraftGuard).toHaveBeenLastCalledWith(false, true);
    await act(async () => mockPhotoEditor?.onBusyChange(false));
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(2));
    expect(JSON.parse(mockApiFetch.mock.calls[1][1].body)).toMatchObject({
      directoryVisible: false,
      headline: "Rovers",
      showPhoto: true,
    });
  });

  describe.each(["participant", "sponsor"])("fields to fill in, for a %s", (attendance) => {
    beforeEach(() => {
      mockAttendance = attendance;
    });
    afterEach(() => {
      mockAttendance = null;
    });

    it("asks in the field itself, with no label, example or hint around it", async () => {
      mockApiFetch.mockResolvedValueOnce(profile);
      const view = await renderMobile(<NetworkingProfileScreen />);
      const headline = await screen.findByLabelText("publicProfileHeadlineWork");
      expect(headline.props.placeholder).toBe("publicProfileHeadlineWork");
      const fields = view.container.queryAll((node) =>
        ["publicProfileHeadlineWork", "publicProfileLocation", "networkingBio"].includes(
          node.props.accessibilityLabel,
        ),
      );
      expect(fields.map((field) => field.props.accessibilityLabel)).toEqual([
        "publicProfileHeadlineWork",
        "publicProfileLocation",
        "networkingBio",
      ]);
      expect(screen.getByLabelText("publicProfileLocation").props.placeholder).toBe(
        "publicProfileLocation",
      );
      expect(screen.getByLabelText("networkingBio").props.placeholder).toBe("networkingBioPrompt");
      expect(screen.queryByText("publicProfileHeadlineWork")).toBeNull();
      expect(screen.queryByText("publicProfileLocation")).toBeNull();
      expect(screen.queryByPlaceholderText(/Placeholder$/)).toBeNull();
    });

    it("keeps each field's name once it is filled in", async () => {
      mockApiFetch.mockResolvedValueOnce({
        ...shared,
        headline: "Robots",
        bio: "Rovers",
        locationNote: "Table 12",
      });
      await renderMobile(<NetworkingProfileScreen />);
      const headline = await screen.findByLabelText("publicProfileHeadlineWork");
      expect(headline.props.value).toBe("Robots");
      expect(screen.getByLabelText("networkingBio").props.value).toBe("Rovers");
      expect(screen.getByLabelText("publicProfileLocation").props.value).toBe("Table 12");
    });
  });

  it("keeps the headline and the location in one paragraph, and the bio as written", async () => {
    mockApiFetch.mockResolvedValue(shared);
    await renderMobile(<NetworkingProfileScreen />);
    const headline = await screen.findByLabelText("publicProfileHeadlineWork");
    await fireEvent.changeText(headline, "Robots\nand rovers");
    await fireEvent.changeText(screen.getByLabelText("publicProfileLocation"), "Table 12\nHall");
    await fireEvent.changeText(screen.getByLabelText("networkingBio"), "One\nTwo");
    expect(headline.props.value).toBe("Robots and rovers");
    expect(screen.getByLabelText("publicProfileLocation").props.value).toBe("Table 12 Hall");
    expect(screen.getByLabelText("networkingBio").props.value).toBe("One\nTwo");
  });

  it("closing at once keeps what was just typed", async () => {
    mockApiFetch.mockResolvedValueOnce(shared).mockResolvedValueOnce(shared);
    await renderMobile(<NetworkingProfileScreen />);
    await fireEvent.changeText(await screen.findByLabelText("publicProfileHeadlineWork"), "Other");
    await fireEvent.press(screen.getByRole("button", { name: "close" }));
    expect(mockBack).toHaveBeenCalled();
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(2));
    expect(JSON.parse(mockApiFetch.mock.calls[1][1].body).headline).toBe("Other");
  });

  it("keeps what is typed while a save is on its way, and saves it after", async () => {
    let answer: (value: unknown) => void = () => undefined;
    mockApiFetch
      .mockResolvedValueOnce(shared)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          answer = resolve;
        }),
      )
      .mockResolvedValueOnce({ ...shared, headline: "Second" });
    await renderMobile(<NetworkingProfileScreen />);
    const headline = await screen.findByLabelText("publicProfileHeadlineWork");
    await fireEvent.changeText(headline, "First");
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(2));
    await fireEvent.changeText(headline, "Second");
    await act(async () => answer({ ...shared, headline: "First" }));
    expect(screen.getByLabelText("publicProfileHeadlineWork").props.value).toBe("Second");
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(3));
    expect(JSON.parse(mockApiFetch.mock.calls[2][1].body).headline).toBe("Second");
  });

  it("offers no upload or removal for a CV from the application", async () => {
    mockApiFetch.mockResolvedValueOnce(withApplicationCv);
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("publicProfileHeadlineWork");
    expect(screen.getByRole("switch", { name: /^directoryCv, / })).toBeTruthy();
    expect(screen.queryByText("networkingCvUpload")).toBeNull();
    expect(screen.queryByText("networkingCvReplace")).toBeNull();
    expect(screen.queryByText("networkingCvRemove")).toBeNull();
  });

  it("uploads a CV when there is none, then lets it be shared", async () => {
    const uploaded = { ...shared, cv: { filename: "ada.pdf", source: "upload" as const } };
    mockApiFetch
      .mockResolvedValueOnce(shared)
      .mockResolvedValueOnce(uploaded)
      .mockResolvedValueOnce({ ...uploaded, shareCv: true, preview: withUploadedCv.preview });
    mockPickDocument.mockResolvedValueOnce({
      canceled: false,
      assets: [
        { uri: "file:///ada.pdf", name: "ada.pdf", mimeType: "application/pdf", size: 1000 },
      ],
    });
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("publicProfileHeadlineWork");
    expect(screen.queryByRole("switch", { name: /^directoryCv, / })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "networkingCvUpload" }));

    const eye = await screen.findByRole("switch", { name: /^directoryCv, / });
    const [path, init] = mockApiFetch.mock.calls[1];
    expect(path).toBe("/api/me/public-profile/cv");
    expect(init.method).toBe("POST");
    expect(init.headers["Idempotency-Key"]).toBeTruthy();
    expect(init.body).toBeInstanceOf(FormData);
    expect(init.body.get("file")).toBeInstanceOf(Blob);
    expect(eye.props.accessibilityState.checked).toBe(false);

    await fireEvent.press(eye);
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(3));
    expect(JSON.parse(mockApiFetch.mock.calls[2][1].body)).toMatchObject({ shareCv: true });
    expect(await screen.findByRole("button", { name: "directoryCv" })).toBeTruthy();
  });

  it("rejects a file that is not a PDF before uploading", async () => {
    mockApiFetch.mockResolvedValueOnce(shared);
    mockPickDocument.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: "file:///a.png", name: "a.png", mimeType: "image/png", size: 10 }],
    });
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("publicProfileHeadlineWork");
    await fireEvent.press(screen.getByRole("button", { name: "networkingCvUpload" }));
    await waitFor(() => expect(mockPickDocument).toHaveBeenCalled());
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
  });

  it("replaces and removes an uploaded CV", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    mockApiFetch
      .mockResolvedValueOnce(withUploadedCv)
      .mockResolvedValueOnce(withUploadedCv)
      .mockResolvedValueOnce({ ...shared, cv: null, shareCv: false });
    mockPickDocument.mockResolvedValueOnce({
      canceled: false,
      assets: [{ uri: "file:///new.pdf", name: "new.pdf", mimeType: "application/pdf", size: 5 }],
    });
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("publicProfileHeadlineWork");
    await fireEvent.press(screen.getByRole("button", { name: "networkingCvReplace" }));
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(2));
    expect(mockApiFetch.mock.calls[1][1].method).toBe("POST");

    await fireEvent.press(screen.getByRole("button", { name: "networkingCvRemove" }));
    const buttons = alert.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    buttons.find((button) => button.text === "remove")?.onPress?.();
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(3));
    expect(mockApiFetch.mock.calls[2][1].method).toBe("DELETE");
    await waitFor(() =>
      expect(screen.queryByRole("switch", { name: /^directoryCv, / })).toBeNull(),
    );
    expect(screen.getByRole("button", { name: "networkingCvUpload" })).toBeTruthy();
    alert.mockRestore();
  });
});

describe("Networking profile safe areas and native controls (H55, #935)", () => {
  test("is the form card: chrome under the status bar, rows under the header band", async () => {
    mockApiFetch.mockResolvedValue(shared);
    await renderMobile(<NetworkingProfileRoute />, { insets: { top: 47 } });
    const chromeTop = 47 + 18;
    const close = await screen.findByRole("button", { name: "close" });
    expect(StyleSheet.flatten(close.props.style).top).toBe(chromeTop);
    expect(screen.getByRole("header", { name: "networkingTitle" })).toBeTruthy();
    expect(
      StyleSheet.flatten(
        screen.getByTestId("networking-profile-scroll").props.contentContainerStyle,
      ).paddingTop,
    ).toBe(chromeTop + IMMERSIVE_HEADER_BAND);
  });

  test("has no checkmark and never asks to discard: edits are saved, not pending", async () => {
    mockApiFetch.mockResolvedValue(shared);
    await renderMobile(<NetworkingProfileRoute />);
    await fireEvent.changeText(await screen.findByLabelText("publicProfileHeadlineWork"), "Other");
    expect(screen.queryByRole("button", { name: "save" })).toBeNull();
    expect(mockDraftGuard.mock.calls.some(([dirty]) => dirty)).toBe(false);
    expect(mockDraftGuard).toHaveBeenLastCalledWith(false, false);
  });

  test("previews the pending card in the scanned profile screen, without saving it", async () => {
    mockApiFetch.mockResolvedValue({ ...shared, directoryVisible: false });
    await renderMobile(<NetworkingProfileRoute />);
    await fireEvent.press(await screen.findByRole("button", { name: "networkingPreview" }));
    expect(await screen.findByTestId("scanned-profile")).toBeTruthy();
    expect(mockApiFetch.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false);
  });
  test("the share panel stands in the cards' column, in the middle of a wide window (H55)", async () => {
    mockApiFetch.mockResolvedValue(shared);
    await renderMobile(<NetworkingProfileRoute />);
    const column = await screen.findByTestId("networking-share-column");
    const style = StyleSheet.flatten(column.props.style);
    expect(style).toMatchObject({ alignSelf: "center", width: "100%" });
    // `alignSelf` does nothing on a box pinned to both sides.
    expect(style.position).toBeUndefined();
  });
  test("previewing has an exit that returns to the editor with edits intact", async () => {
    mockApiFetch.mockResolvedValue({ ...shared, directoryVisible: false });
    await renderMobile(<NetworkingProfileRoute />);
    await fireEvent.changeText(await screen.findByLabelText("publicProfileHeadlineWork"), "Rovers");
    await fireEvent.press(screen.getByRole("button", { name: "networkingPreview" }));
    expect(await screen.findByTestId("scanned-profile")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "networkingPreviewExit" }));
    await waitFor(() => expect(screen.queryByTestId("scanned-profile")).toBeNull());
    expect(screen.getByLabelText("publicProfileHeadlineWork").props.value).toBe("Rovers");
  });
  const hidden = { ...shared, directoryVisible: false };
  const saved = () => mockApiFetch.mock.calls.filter(([, init]) => init?.method === "PUT");
  const answer = async (ask: jest.SpyInstance, text: string) => {
    const buttons = ask.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    await act(async () => buttons.find((button) => button.text === text)?.onPress?.());
  };

  test("switching sharing on asks first and applies at once", async () => {
    mockApiFetch.mockImplementation(async (_path, init) =>
      init?.method === "PUT" ? shared : hidden,
    );
    const ask = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    try {
      await renderMobile(<NetworkingProfileRoute />);
      const toggle = () => screen.getByRole("switch", { name: /^publicProfileVisible, / });
      expect(
        await screen.findByRole("switch", { name: "publicProfileVisible, networkingNotShared" }),
      ).toBeTruthy();
      await fireEvent(toggle(), "valueChange", true);
      expect(ask.mock.calls[0][1]).toBe("networkingAudience");
      expect(saved()).toHaveLength(0);
      await answer(ask, "networkingShareAction");
      await waitFor(() =>
        expect(
          screen.getByRole("switch", { name: "publicProfileVisible, networkingShared" }),
        ).toBeTruthy(),
      );
      expect(JSON.parse(saved()[0][1].body).directoryVisible).toBe(true);
      expect(toggle().props.value).toBe(true);
      expect(mockBack).not.toHaveBeenCalled();
    } finally {
      ask.mockRestore();
    }
  });

  test("not confirming leaves the profile unshared; an edit alone never shares it", async () => {
    mockApiFetch.mockResolvedValue(hidden);
    const ask = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    try {
      await renderMobile(<NetworkingProfileRoute />);
      const toggle = await screen.findByRole("switch", { name: /^publicProfileVisible, / });
      await fireEvent(toggle, "valueChange", true);
      expect(screen.getByRole("switch", { name: /^publicProfileVisible, / }).props.value).toBe(
        false,
      );
      await fireEvent.changeText(screen.getByLabelText("publicProfileHeadlineWork"), "Rovers");
      await waitFor(() => expect(saved()).toHaveLength(1));
      expect(JSON.parse(saved()[0][1].body)).toMatchObject({
        directoryVisible: false,
        headline: "Rovers",
      });
    } finally {
      ask.mockRestore();
    }
  });

  test("stopping never asks, and a failure puts the switch back", async () => {
    mockApiFetch.mockImplementation(async (_path, init) => {
      if (init?.method === "PUT") throw new Error("offline");
      return shared;
    });
    const ask = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    try {
      await renderMobile(<NetworkingProfileRoute />);
      const toggle = () => screen.getByRole("switch", { name: /^publicProfileVisible, / });
      expect(
        await screen.findByRole("switch", { name: "publicProfileVisible, networkingShared" }),
      ).toBeTruthy();
      await fireEvent(toggle(), "valueChange", false);
      await waitFor(() => expect(saved()).toHaveLength(1));
      expect(JSON.parse(saved()[0][1].body).directoryVisible).toBe(false);
      await waitFor(() => expect(toggle().props.value).toBe(true));
      expect(ask).not.toHaveBeenCalled();
    } finally {
      ask.mockRestore();
    }
  });
  test("wide networking content is a centered readable column, not edge to edge", async () => {
    const dimensions = jest
      .spyOn(require("react-native"), "useWindowDimensions")
      .mockReturnValue({ width: 1200, height: 900, scale: 2, fontScale: 1 });
    try {
      mockApiFetch.mockResolvedValue(shared);
      await renderMobile(<NetworkingProfileRoute />);
      const content = StyleSheet.flatten(
        screen.getByTestId("networking-profile-scroll").props.contentContainerStyle,
      );
      expect(content.width).toBe("100%");
      expect(content.maxWidth).toBeLessThan(1200);
      expect(content.alignSelf).toBe("center");
    } finally {
      dimensions.mockRestore();
    }
  });
});
