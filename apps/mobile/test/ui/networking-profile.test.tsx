import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { Alert, StyleSheet } from "react-native";

const mockApiFetch = jest.fn();
const mockPush = jest.fn();
const mockBack = jest.fn();
let mockParams: { from?: string } = {};
const mockPickDocument = jest.fn();
const mockHeaderOptions = jest.fn();
jest.mock("@/components/adaptive-frame", () => ({
  // Same branch as the real HOC: unwrapped on iOS with Liquid Glass, framed otherwise.
  withNativeHeaderSheet: (Screen: unknown) => (props: object) => {
    const ReactLib = require("react");
    const { View } = require("react-native");
    const { isRealLiquidGlassAvailable } = require("@/components/glass-view");
    const screen = ReactLib.createElement(Screen as never, props);
    return process.env.EXPO_OS === "ios" && isRealLiquidGlassAvailable()
      ? screen
      : ReactLib.createElement(View, { testID: "networking-sheet-frame" }, screen);
  },
  withSheetFrame: (Screen: unknown) => (props: object) => {
    const ReactLib = require("react");
    const { View } = require("react-native");
    return ReactLib.createElement(
      View,
      { testID: "networking-sheet-frame" },
      ReactLib.createElement(Screen, props),
    );
  },
}));
let mockNativeHeader = false;
jest.mock("@/components/glass-view", () => ({
  GlassView: ({ children }: { children?: unknown }) => children,
  isRealLiquidGlassAvailable: () => mockNativeHeader,
}));
jest.mock("@/components/form-modal-sections", () => ({
  IMMERSIVE_HEADER_BAND: 72,
  ImmersiveHeader: ({ title }: { title: string }) =>
    require("react").createElement(require("react-native").Text, null, title),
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
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
  useIsFocused: () => true,
  useRouter: () => ({ push: mockPush, back: mockBack }),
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
jest.mock("@/lib/haptics", () => ({ haptic: jest.fn() }));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#000000" }) }));
jest.mock("@/components/native-ui", () => {
  const ReactLib = require("react");
  const Native = require("react-native");
  const box = ({ children }: { children?: unknown }) =>
    ReactLib.createElement(Native.View, null, children);
  return {
    AppSwitch: (props: object) => ReactLib.createElement(Native.Switch, props),
    SWITCH_IN_ROW_STYLE: {},
    ActionButton: ({ label, onPress }: { label: string; onPress: () => void }) =>
      ReactLib.createElement(
        Native.Pressable,
        { accessibilityLabel: label, accessibilityRole: "button", onPress },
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
jest.mock("@/lib/github", () => ({
  fetchGithubAccount: () => mockFetchGithubAccount(),
  linkGithubAccount: (selectAccount: boolean) => mockLinkGithubAccount(selectAccount),
}));

import { IMMERSIVE_HEADER_BAND } from "@/components/form-modal-sections";
import { NetworkingInvite } from "@/components/networking-invite";
import NetworkingProfileScreen from "@/components/networking-profile-screen";
import NetworkingProfileRoute from "../../app/networking-profile";
import { renderMobile } from "./render";

const profile = {
  directoryVisible: false,
  showSurname: false,
  showPhoto: false,
  showProject: true,
  showGithub: true,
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

function opacityOf(element: { props: { style?: unknown } }): number | undefined {
  return (StyleSheet.flatten(element.props.style as object) as { opacity?: number })?.opacity;
}

beforeEach(() => {
  mockNativeHeader = false;
  mockHeaderOptions.mockReset();
  mockApiFetch.mockReset();
  mockFetchGithubAccount.mockReset().mockResolvedValue({ configured: true, login: null });
  mockLinkGithubAccount.mockReset();
  mockPush.mockReset();
  mockBack.mockReset();
  mockPickDocument.mockReset();
});

describe("NetworkingInvite after confirming a spot (H15)", () => {
  it("explains the profile and opens the editor when it was never created", async () => {
    mockApiFetch.mockResolvedValue(profile);
    await renderMobile(<NetworkingInvite />);
    expect(await screen.findByText("networkingInvite")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "networkingInviteAction" }));
    expect(mockPush).toHaveBeenCalledWith("/networking-profile");
  });

  it("stays out of the way once the profile has been created", async () => {
    mockApiFetch.mockResolvedValue({ ...profile, consentedAt: "2026-10-10T10:00:00.000Z" });
    await renderMobile(<NetworkingInvite />);
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalled());
    expect(screen.queryByText("networkingInvite")).toBeNull();
  });

  it("hides when the profile cannot be read", async () => {
    mockApiFetch.mockRejectedValue(new Error("403"));
    await renderMobile(<NetworkingInvite />);
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalled());
    expect(screen.queryByText("networkingInvite")).toBeNull();
  });
});

describe("NetworkingProfileScreen", () => {
  it("starts in edit mode while nothing is shared, with the photo control", async () => {
    mockApiFetch.mockResolvedValueOnce(profile);
    await renderMobile(<NetworkingProfileScreen />);
    expect(await screen.findByLabelText("photo-menu:Ada Lovelace")).toBeTruthy();
    expect(screen.getByLabelText("networkingHeadline")).toBeTruthy();
    expect(screen.getByRole("switch", { name: /^networkingShowProject/ })).toBeTruthy();
  });

  it("asks someone who is not competing what they do, with no project to show", async () => {
    mockAttendance = "sponsor";
    mockApiFetch.mockResolvedValueOnce(profile);
    await renderMobile(<NetworkingProfileScreen />);
    expect(await screen.findByLabelText("networkingHeadlineWork")).toBeTruthy();
    expect(screen.queryByLabelText("networkingHeadline")).toBeNull();
    expect(screen.queryByRole("switch", { name: /^networkingShowProject/ })).toBeNull();
    mockAttendance = null;
  });

  it("edits in place, greys the CV when its eye is closed and saves shareCv false", async () => {
    mockApiFetch.mockResolvedValueOnce(withUploadedCv).mockResolvedValueOnce({
      ...withUploadedCv,
      shareCv: false,
      preview: { ...withUploadedCv.preview, cvUrl: null },
    });
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("networkingHeadline");
    const eye = screen.getByRole("switch", { name: /^directoryCv, / });
    expect(eye.props.accessibilityState.checked).toBe(true);
    expect(opacityOf(screen.getByRole("button", { name: "directoryCv" }))).toBe(1);

    await fireEvent.press(eye);
    expect(
      screen.getByRole("switch", { name: /^directoryCv, / }).props.accessibilityState.checked,
    ).toBe(false);
    expect(opacityOf(screen.getByRole("button", { name: "directoryCv" }))).toBe(0.4);

    await fireEvent.changeText(screen.getByLabelText("networkingHeadline"), " Rovers ");
    await fireEvent.press(screen.getByRole("button", { name: "save" }));
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(2));
    const [path, init] = mockApiFetch.mock.calls[1];
    expect(path).toBe("/api/me/public-profile");
    expect(init.method).toBe("PUT");
    expect(init.headers["Idempotency-Key"]).toBeTruthy();
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({ shareCv: false, headline: "Rovers", directoryVisible: true });
    expect(body.socials).toEqual([]);
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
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
    await screen.findByLabelText("networkingHeadline");
    await fireEvent.press(screen.getByRole("button", { name: "networkingLinkAdd" }));
    expect(screen.getByLabelText("networkingLinkUrl 1")).toBeTruthy();
    // A new row takes the first unused network and only asks for its handle, as on web.
    await fireEvent.changeText(
      screen.getByLabelText("networkingLinkUrl 1"),
      "https://www.linkedin.com/in/ada",
    );
    // Only the handle: no address that wraps.
    expect(screen.getByLabelText("networkingLinkUrl 1").props.value).toBe("ada");
    // Switching to Instagram from the network menu keeps the handle.
    await fireEvent.press(screen.getByRole("menuitem", { name: "Instagram" }));
    expect(screen.getByLabelText("networkingLinkUrl 1").props.value).toBe("ada");
    await fireEvent.changeText(screen.getByLabelText("networkingLinkUrl 1"), "@lovelace");
    await fireEvent.press(screen.getByRole("menuitem", { name: "LinkedIn" }));
    await fireEvent.press(screen.getByRole("button", { name: "save" }));
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(2));
    expect(JSON.parse(mockApiFetch.mock.calls[1][1].body).socials).toEqual([
      { kind: "linkedin", url: "https://linkedin.com/in/lovelace" },
    ]);
    await screen.findByLabelText("networkingHeadline");
    expect(screen.getByLabelText("networkingLinkUrl 1").props.value).toBe(link.url);
    await fireEvent.press(screen.getByRole("menuitem", { name: "remove" }));
    expect(screen.queryByLabelText("networkingLinkUrl 1")).toBeNull();
  });

  it("hides linked GitHub with its eye and saves showGithub (#934)", async () => {
    mockFetchGithubAccount.mockResolvedValue({ configured: true, login: "ada" });
    mockApiFetch.mockResolvedValueOnce(shared).mockResolvedValueOnce(shared);
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("networkingHeadline");
    expect(await screen.findByText("ada")).toBeTruthy();
    await fireEvent.press(screen.getByRole("switch", { name: /^networkingShowGithub, / }));
    expect(opacityOf(screen.getByText("ada"))).toBe(0.4);
    await fireEvent.press(screen.getByRole("button", { name: "save" }));
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(2));
    expect(JSON.parse(mockApiFetch.mock.calls[1][1].body).showGithub).toBe(false);
  });

  it("links GitHub when none is linked and another account from the menu (#934)", async () => {
    mockApiFetch.mockResolvedValueOnce(shared);
    mockLinkGithubAccount.mockResolvedValue(true);
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("networkingHeadline");
    mockFetchGithubAccount.mockResolvedValue({ configured: true, login: "ada" });
    await fireEvent.press(await screen.findByRole("button", { name: "networkingGithubLink" }));
    expect(mockLinkGithubAccount).toHaveBeenCalledWith(false);
    expect(await screen.findByRole("button", { name: "GitHub, ada" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("menuitem", { name: "networkingGithubRelink" }));
    expect(mockLinkGithubAccount).toHaveBeenLastCalledWith(true);
  });

  it("hides and shows linked GitHub from its menu (#934)", async () => {
    mockFetchGithubAccount.mockResolvedValue({ configured: true, login: "ada" });
    mockApiFetch.mockResolvedValueOnce(shared);
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("networkingHeadline");
    expect(await screen.findByText("ada")).toBeTruthy();
    await fireEvent.press(screen.getByRole("menuitem", { name: "networkingGithubHide" }));
    expect(opacityOf(screen.getByText("ada"))).toBe(0.4);
    await fireEvent.press(screen.getByRole("menuitem", { name: "networkingGithubShow" }));
    expect(opacityOf(screen.getByText("ada"))).toBe(1);
  });

  it("links GitHub from a new row's network menu (#934)", async () => {
    mockFetchGithubAccount.mockResolvedValue({ configured: true, login: null });
    mockApiFetch.mockResolvedValueOnce(shared);
    mockLinkGithubAccount.mockResolvedValue(true);
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("networkingHeadline");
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
    await screen.findByLabelText("networkingHeadline");
    await fireEvent.press(await screen.findByRole("button", { name: "networkingGithubLink" }));
    expect(mockLinkGithubAccount).toHaveBeenCalledWith(false);
    // The row comes back usable for another attempt; the failure banner reports it.
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "networkingGithubLink" }).props.accessibilityState
          ?.disabled,
      ).toBeFalsy(),
    );
  });

  it("keeps a blank row when another field changes and omits it from save (#935)", async () => {
    mockApiFetch.mockResolvedValueOnce(profile).mockResolvedValueOnce(shared);
    await renderMobile(<NetworkingProfileScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "networkingLinkAdd" }));
    await fireEvent.changeText(screen.getByLabelText("networkingHeadline"), "Robots");
    expect(screen.getByLabelText("networkingLinkUrl 1")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "save" }));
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
    await fireEvent.press(screen.getByRole("button", { name: "save" }));
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText("networkingLinkUrl 1").props.value).toBe("http://invalid.example");
    // The sixth row's menu: its Remove is the last one rendered.
    await fireEvent.press(screen.getAllByRole("menuitem", { name: "remove" }).at(-1)!);
    expect(screen.getByRole("button", { name: "networkingLinkAdd" })).toBeTruthy();
  });

  it("keeps hidden photo and surname on screen while editing", async () => {
    mockApiFetch.mockResolvedValueOnce(shared);
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("networkingHeadline");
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
    await screen.findByLabelText("networkingHeadline");
    const eye = () => screen.getByRole("switch", { name: /^networkingShowPhoto, / });
    const save = () => screen.getByRole("button", { name: "save" });

    await act(async () => mockPhotoEditor?.onShown());
    expect(eye().props.accessibilityState.checked).toBe(true);
    // Already stored with the upload: nothing is left to save, and nothing else was shared.
    expect(save().props.accessibilityState?.disabled).toBe(true);
    expect(screen.getByLabelText("networkingShare").props.value).toBe(false);
    expect(mockApiFetch).toHaveBeenCalledTimes(1);

    await fireEvent.changeText(screen.getByLabelText("networkingHeadline"), "Rovers");
    await act(async () => mockPhotoEditor?.onBusyChange(true));
    expect(save().props.accessibilityState?.disabled).toBe(true);
    await act(async () => mockPhotoEditor?.onBusyChange(false));
    await fireEvent.press(save());
    await waitFor(() => expect(mockApiFetch).toHaveBeenCalledTimes(2));
    expect(JSON.parse(mockApiFetch.mock.calls[1][1].body)).toMatchObject({
      directoryVisible: false,
      headline: "Rovers",
      showPhoto: true,
    });
  });

  it("explains the headline and where to be found with an example each", async () => {
    mockApiFetch.mockResolvedValueOnce(profile);
    await renderMobile(<NetworkingProfileScreen />);
    expect(await screen.findByText("networkingHeadline")).toBeTruthy();
    expect(screen.getByPlaceholderText("networkingHeadlinePlaceholder")).toBeTruthy();
    expect(screen.getByText("networkingLocation")).toBeTruthy();
    expect(screen.getByPlaceholderText("networkingLocationPlaceholder")).toBeTruthy();
    expect(screen.getByText("networkingLocationHint")).toBeTruthy();
  });

  it("discards edits with the close button", async () => {
    mockApiFetch.mockResolvedValueOnce(shared);
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("networkingHeadline");
    await fireEvent.changeText(screen.getByLabelText("networkingHeadline"), "Other");
    await fireEvent.press(screen.getByRole("button", { name: "cancel" }));
    expect(mockBack).toHaveBeenCalled();
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
  });

  it("offers no upload or removal for a CV from the application", async () => {
    mockApiFetch.mockResolvedValueOnce(withApplicationCv);
    await renderMobile(<NetworkingProfileScreen />);
    await screen.findByLabelText("networkingHeadline");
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
    await screen.findByLabelText("networkingHeadline");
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
    await fireEvent.press(screen.getByRole("button", { name: "save" }));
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
    await screen.findByLabelText("networkingHeadline");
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
    await screen.findByLabelText("networkingHeadline");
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
  test("fallback chrome clears a nonzero sheet top safe area", async () => {
    mockApiFetch.mockResolvedValue(shared);
    await renderMobile(<NetworkingProfileRoute />, { insets: { top: 47 } });
    expect(screen.getByTestId("networking-sheet-frame")).toBeTruthy();
    const edit = await screen.findByRole("button", { name: "cancel" });
    expect(StyleSheet.flatten(edit.props.style).top).toBe(47);
    expect(
      StyleSheet.flatten(
        screen.getByTestId("networking-profile-scroll").props.contentContainerStyle,
      ).paddingTop,
    ).toBe(47 + IMMERSIVE_HEADER_BAND);
  });

  test("previews the pending card in the scanned profile screen, without saving it", async () => {
    mockApiFetch.mockResolvedValue({ ...shared, directoryVisible: false });
    await renderMobile(<NetworkingProfileRoute />);
    await fireEvent.press(await screen.findByRole("button", { name: "networkingPreview" }));
    expect(await screen.findByTestId("scanned-profile")).toBeTruthy();
    expect(mockApiFetch.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false);
  });
  test("previewing has an exit that returns to the editor with edits intact", async () => {
    mockApiFetch.mockResolvedValue({ ...shared, directoryVisible: false });
    await renderMobile(<NetworkingProfileRoute />);
    await fireEvent.changeText(await screen.findByLabelText("networkingHeadline"), "Rovers");
    await fireEvent.press(screen.getByRole("button", { name: "networkingPreview" }));
    expect(await screen.findByTestId("scanned-profile")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "networkingPreviewExit" }));
    await waitFor(() => expect(screen.queryByTestId("scanned-profile")).toBeNull());
    expect(screen.getByLabelText("networkingHeadline").props.value).toBe("Rovers");
  });
  const hidden = { ...shared, directoryVisible: false };
  const saved = () => mockApiFetch.mock.calls.filter(([, init]) => init?.method === "PUT");
  const answer = async (ask: jest.SpyInstance, text: string) => {
    const buttons = ask.mock.calls[0][2] as { text: string; onPress?: () => void }[];
    await act(async () => buttons.find((button) => button.text === text)?.onPress?.());
  };

  test("from onboarding, the checkmark alone shares, after its consent", async () => {
    mockParams = { from: "onboarding" };
    mockApiFetch.mockResolvedValue(hidden);
    const ask = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    try {
      await renderMobile(<NetworkingProfileRoute />);
      const toggle = await screen.findByRole("switch", { name: "networkingShare" });
      expect(toggle.props.value).toBe(true);
      expect(screen.getByText("networkingShareOnConfirm")).toBeTruthy();
      expect(screen.getAllByRole("button", { name: "networkingShareAction" })).toHaveLength(1);
      await fireEvent.press(screen.getByRole("button", { name: "networkingShareAction" }));
      expect(ask.mock.calls[0][1]).toBe("networkingAudience");
      expect(saved()).toHaveLength(0);
      await answer(ask, "networkingShareAction");
      await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
      expect(JSON.parse(saved()[0][1].body).directoryVisible).toBe(true);
    } finally {
      ask.mockRestore();
      mockParams = {};
    }
  });

  test("from onboarding, switching sharing off saves hidden without asking", async () => {
    mockParams = { from: "onboarding" };
    mockApiFetch.mockResolvedValue(hidden);
    const ask = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    try {
      await renderMobile(<NetworkingProfileRoute />);
      await fireEvent(
        await screen.findByRole("switch", { name: "networkingShare" }),
        "valueChange",
        false,
      );
      expect(screen.getByText("networkingNotShared")).toBeTruthy();
      await fireEvent.changeText(screen.getByLabelText("networkingHeadline"), "Rovers");
      await fireEvent.press(screen.getByRole("button", { name: "save" }));
      await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
      expect(ask).not.toHaveBeenCalled();
      expect(JSON.parse(saved()[0][1].body)).toMatchObject({
        directoryVisible: false,
        headline: "Rovers",
      });
    } finally {
      ask.mockRestore();
      mockParams = {};
    }
  });

  test("the switch neither asks nor saves; canceling the consent keeps the edits", async () => {
    mockApiFetch.mockResolvedValue(hidden);
    const ask = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    try {
      await renderMobile(<NetworkingProfileRoute />);
      const toggle = await screen.findByRole("switch", { name: "networkingShare" });
      expect(toggle.props.value).toBe(false);
      await fireEvent.changeText(screen.getByLabelText("networkingHeadline"), "Rovers");
      await fireEvent(toggle, "valueChange", true);
      expect(ask).not.toHaveBeenCalled();
      await fireEvent.press(screen.getByRole("button", { name: "networkingShareAction" }));
      await answer(ask, "cancel");
      expect(saved()).toHaveLength(0);
      expect(mockBack).not.toHaveBeenCalled();
      expect(screen.getByLabelText("networkingHeadline").props.value).toBe("Rovers");
      expect(screen.getByRole("switch", { name: "networkingShare" }).props.value).toBe(true);
    } finally {
      ask.mockRestore();
    }
  });

  test("stopping sharing is announced and saved straight through", async () => {
    mockApiFetch.mockResolvedValue(shared);
    const ask = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    try {
      await renderMobile(<NetworkingProfileRoute />);
      expect(await screen.findByText("networkingShared")).toBeTruthy();
      await fireEvent(
        screen.getByRole("switch", { name: "networkingShare" }),
        "valueChange",
        false,
      );
      expect(screen.getByText("networkingStopOnConfirm")).toBeTruthy();
      await fireEvent.press(screen.getByRole("button", { name: "save" }));
      await waitFor(() => expect(mockBack).toHaveBeenCalled());
      expect(ask).not.toHaveBeenCalled();
      expect(JSON.parse(saved()[0][1].body).directoryVisible).toBe(false);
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
