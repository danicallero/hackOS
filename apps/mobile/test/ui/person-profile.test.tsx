import "./profile-page-mocks";
import { mascotAvatarChoice } from "@hackos/shared/mascot-avatars";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { Alert, Dimensions, Linking, Platform, StyleSheet } from "react-native";
import { PersonProfileScreen } from "@/components/person-profile-screen";
import { resetStatusNoticeAttempts } from "@/components/status-notice";
import { ApiError, apiFetch } from "@/lib/api";
import type { DiaryEntry } from "@/lib/diary";
import type { DirectoryEntry } from "@/lib/directory";
import { HEADLINE_MAX } from "@/lib/networking-profile";
import { clearProfileSeeds, personSeed, seedPeople, seedRequester } from "@/lib/profile-seed";
import { NO_SIDE_REGION, type SideRegion, SideRegionProvider } from "@/lib/side-region";
import { bandLead } from "@/theme/layout-participant";
import { zIndex } from "@/theme/tokens";
import { renderMobile } from "./render";

let mockId = "101";
let mockFocused = true;
const mockStatusBar = jest.fn((_props: { style?: string; hidden?: boolean }) => null);
const mockSetStatusBarStyle = jest.fn();
jest.mock("expo-status-bar", () => ({
  StatusBar: Object.assign((props: { style?: string; hidden?: boolean }) => mockStatusBar(props), {
    setStyle: (style: string) => mockSetStatusBarStyle(style),
  }),
}));
const mockBack = jest.fn();
const mockCanGoBack = jest.fn(() => true);
const mockRouterPush = jest.fn();
const mockPreventDismissal: jest.Mock = jest.fn();
jest.mock("expo-router", () => ({
  useNavigation: () => ({ setOptions: () => undefined }),
  usePreventZoomTransitionDismissal: (options: unknown) => mockPreventDismissal(options),
  useLocalSearchParams: () => ({ id: mockId }),
  Link: require("./mock-link").makeLink((href: unknown) => mockRouterPush(href)),
  useRouter: () => ({ back: mockBack, canGoBack: () => mockCanGoBack(), push: mockRouterPush }),
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
  useIsFocused: () => mockFocused,
}));
const mockDownload: jest.Mock = jest.fn();
const mockDeletedDirectories: string[] = [];
jest.mock("expo-file-system", () => ({
  Paths: { cache: "cache" },
  Directory: class {
    exists = true;
    uri: string;
    constructor(location: string) {
      this.uri = location;
    }
    create() {}
    delete() {
      mockDeletedDirectories.push(this.uri);
    }
  },
  File: class {
    static downloadFileAsync(...args: unknown[]): unknown {
      return mockDownload(...args);
    }
    exists = false;
    delete() {}
  },
}));
// The system viewer (#935): Quick Look on iOS, PdfRenderer pages on Android.
const mockFilePreview = {
  preview: jest.fn(),
  renderPdf: jest.fn(),
};
let mockFilePreviewAvailable = true;
jest.mock("@/modules/file-preview", () => ({
  __esModule: true,
  get default() {
    return mockFilePreviewAvailable ? mockFilePreview : null;
  },
}));
const mockShare = jest.fn();
jest.mock("expo-sharing", () => ({
  isAvailableAsync: async () => true,
  shareAsync: (...args: unknown[]) => mockShare(...args),
}));
jest.mock("@/lib/me-context", () => ({ useMeContext: () => ({ me: { capabilities: [] } }) }));
let mockTint: string | null = null;
jest.mock("@/lib/image-tint", () => ({
  prefetchImageTint: jest.fn(),
  useImageBleed: () => false,
  useImageTint: (uri: string | null | undefined) => ({
    color: uri ? mockTint : null,
    settled: !uri || mockTint !== null,
    fromCache: true,
  }),
}));

const profile: DirectoryEntry = {
  userId: 101,
  displayName: "Ana Souto",
  photoUrl: "/api/users/101/photo?v=abc",
  headline: "Robotics engineer",
  bio: "I build rovers.",
  locationNote: "Table 12",
  socials: [
    { kind: "github", url: "https://github.com/ana" },
    { kind: "website", url: "https://ana.dev/" },
  ],
  cvUrl: "/api/directory/101/cv",
  projects: [{ kind: "project", id: 1, name: "Rover" }],
  challenges: [{ id: 2, name: "Robotics" }],
};

const entry: DiaryEntry = {
  id: 7,
  kind: "person",
  starred: false,
  note: "Ask about the arm",
  createdAt: "2026-10-10T10:00:00.000Z",
  updatedAt: "2026-10-10T10:00:00.000Z",
  person: {
    userId: 101,
    displayName: "Ana Souto",
    photoUrl: null,
    headline: null,
    locationNote: null,
    projects: [],
    challenges: [],
  },
  sponsor: null,
};

let personResult: DirectoryEntry | Error;
let diary: DiaryEntry[];

beforeEach(() => {
  clearProfileSeeds();
  resetStatusNoticeAttempts();
  mockId = "101";
  mockFocused = true;
  mockStatusBar.mockClear();
  mockSetStatusBarStyle.mockClear();
  personResult = profile;
  mockTint = null;
  diary = [entry];
  mockDownload.mockReset().mockResolvedValue({ uri: "file:///cache/ana-souto-cv.pdf" });
  mockShare.mockReset().mockResolvedValue(undefined);
  mockFilePreviewAvailable = true;
  mockFilePreview.preview.mockReset().mockResolvedValue(undefined);
  mockFilePreview.renderPdf.mockReset().mockResolvedValue({
    directory: "file:///cache/pdf-pages-1",
    pages: [
      { uri: "file:///cache/pdf-pages-1/page-0.jpg", width: 1080, height: 1528 },
      { uri: "file:///cache/pdf-pages-1/page-1.jpg", width: 1080, height: 1528 },
    ],
  });
  mockDeletedDirectories.length = 0;
  jest.mocked(apiFetch).mockReset();
  jest.mocked(apiFetch).mockImplementation(async (path: string, init?: RequestInit) => {
    if (path === "/api/directory/101") {
      if (personResult instanceof Error) throw personResult;
      return personResult;
    }
    if (path === "/api/me/diary") return { items: diary };
    if (path === "/api/public/challenges") return { items: [] };
    if (init?.method === "PATCH") return { ...entry, ...JSON.parse(String(init.body)) };
    return undefined;
  });
});

const HIDDEN = { includeHiddenElements: true };

it("shows the profile while the diary request is still pending", async () => {
  const fetchProfile = jest.mocked(apiFetch).getMockImplementation();
  let resolveDiary!: (value: { items: DiaryEntry[] }) => void;
  const pendingDiary = new Promise<{ items: DiaryEntry[] }>((resolve) => {
    resolveDiary = resolve;
  });
  jest
    .mocked(apiFetch)
    .mockImplementation((path, init) =>
      path === "/api/me/diary"
        ? pendingDiary
        : (fetchProfile?.(path, init) ?? Promise.resolve(null)),
    );

  await renderMobile(<PersonProfileScreen />);
  expect(await screen.findByText("Robotics engineer")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "diaryEditNote" })).toBeNull();

  await act(async () => resolveDiary({ items: [entry] }));
  expect(screen.getByRole("button", { name: "diaryEditNote" })).toBeTruthy();
});

it("shows the whole profile with the saved note", async () => {
  await renderMobile(<PersonProfileScreen />);
  expect(await screen.findByText("Ana Souto")).toBeTruthy();
  for (const text of ["Robotics engineer", "I build rovers.", "Table 12", "Rover", "Robotics"]) {
    expect(screen.getByText(text)).toBeTruthy();
  }
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue(true);
  // #935: the note stays private behind its button, which edits it when there is one.
  expect(screen.queryByText("Ask about the arm")).toBeNull();
  expect(screen.getByRole("button", { name: "diaryEditNote" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "diaryNote" })).toBeNull();
  expect(screen.getByRole("link", { name: "directoryWebsite, ana.dev" })).toBeTruthy();
  await fireEvent.press(screen.getByRole("link", { name: "GitHub, github.com/ana" }));
  expect(open).toHaveBeenCalledWith("https://github.com/ana");
});

it("keeps its way back when a screen appears below after a link opened it (H8)", async () => {
  mockCanGoBack.mockReturnValueOnce(false);
  await renderMobile(<PersonProfileScreen />);
  await screen.findByText("Ana Souto");
  expect(screen.getByRole("button", { name: "back" })).toBeTruthy();
});

it("lets the longest headline wrap, centred and uncut (H55)", async () => {
  const headline = "Robotics ".repeat(9).slice(0, HEADLINE_MAX).trim();
  personResult = { ...profile, headline };
  await renderMobile(<PersonProfileScreen />);
  const line = await screen.findByText(headline);
  expect(line.props.numberOfLines).toBeUndefined();
  expect(StyleSheet.flatten(line.props.style).textAlign).toBe("center");
});

it("draws the photo itself behind the header (H44, H48)", async () => {
  await renderMobile(<PersonProfileScreen />);
  await screen.findByText("Ana Souto");
  expect(JSON.stringify(screen.getByTestId("profile-photo-image", HIDDEN).props.source)).toContain(
    String(profile.photoUrl),
  );
});

it("keeps the downward drag for the photo, bounding the zoom dismissal only after mount (H55)", async () => {
  mockPreventDismissal.mockClear();
  const view = await renderMobile(<PersonProfileScreen />);
  await screen.findByText("Ana Souto");
  expect(mockPreventDismissal.mock.calls[0]).toEqual([undefined]);
  expect(mockPreventDismissal).toHaveBeenLastCalledWith({
    unstable_dismissalBoundsRect: { maxX: 32 },
  });
  await view.unmount();

  personResult = { ...profile, photoUrl: null };
  await renderMobile(<PersonProfileScreen />);
  await screen.findByText("Ana Souto");
  expect(mockPreventDismissal).toHaveBeenLastCalledWith(undefined);
});

it("uses the assigned mascot background without a photo (H48)", async () => {
  personResult = { ...profile, photoUrl: null };
  await renderMobile(<PersonProfileScreen />);
  await screen.findByText("Ana Souto");
  expect(
    StyleSheet.flatten(screen.getByTestId("profile-photo", HIDDEN).props.style).backgroundColor,
  ).toBe(mascotAvatarChoice(profile.userId, "Ana Souto").background);
});

it("lists every company the person belongs to, each opening its page (H44)", async () => {
  personResult = {
    ...profile,
    enterprises: [
      { id: 4, name: "Acme", logoUrl: null },
      { id: 9, name: "Globex", logoUrl: null },
    ],
  };
  await renderMobile(<PersonProfileScreen />);
  await screen.findByText("Ana Souto");
  await fireEvent.press(screen.getByRole("button", { name: "Globex" }));
  expect(screen.getByRole("button", { name: "Acme" })).toBeTruthy();
  expect(mockRouterPush).toHaveBeenCalledWith("/companies/9");
});

it("offers Report on another person's profile (H18)", async () => {
  await renderMobile(<PersonProfileScreen />);
  expect(await screen.findByRole("button", { name: "reportContent" })).toBeTruthy();
});

it("keeps Report available when the diary read fails (H18)", async () => {
  jest.mocked(apiFetch).mockImplementation(async (path: string) => {
    if (path === "/api/directory/101") return personResult;
    throw new Error("offline diary");
  });
  await renderMobile(<PersonProfileScreen />);
  expect(await screen.findByRole("button", { name: "reportContent" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: /diaryRemoveFromDiary/ })).toBeNull();
});

async function layOutProfile(insets: { top: number }) {
  await renderMobile(<PersonProfileScreen />, { insets });
  await screen.findByText("Ana Souto");
  await fireEvent(screen.getByTestId("person-profile"), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 393, height: 852 } },
  });
  return screen.getByTestId("person-profile-scroll").props.contentContainerStyle.minHeight;
}

it.each([
  59, 47, 20,
])("keeps a short profile scrollable to its collapsed header (#935): top inset %i", async (top) => {
  expect(await layOutProfile({ top })).toBeGreaterThan(852);
});

type HostNode = ReturnType<typeof screen.getByTestId>;
function topBands(node: HostNode): HostNode[] {
  const style = StyleSheet.flatten(node.props.style);
  const own = style?.zIndex === zIndex.band && style.top === 0 ? [node] : [];
  return own.concat(
    node.children.flatMap((child) => (typeof child === "string" ? [] : topBands(child))),
  );
}

it.each<[string, SideRegion]>([
  ["beside a side column, where the bar draws no edge", { edge: "right", size: 84 }],
  ["under a native bar, whose blur leaves shapes behind the name", NO_SIDE_REGION],
])("paints its own band %s (H55, #1915)", async (_name, region) => {
  const glass = jest.spyOn(require("@/components/glass-view"), "isRealLiquidGlassAvailable");
  glass.mockReturnValue(true);
  try {
    await renderMobile(
      <SideRegionProvider value={region}>
        <PersonProfileScreen />
      </SideRegionProvider>,
    );
    await screen.findByText("Ana Souto");
    expect(topBands(screen.getByTestId("person-profile"))).toHaveLength(1);
  } finally {
    glass.mockRestore();
  }
});

it("lists every project the person is in (#935)", async () => {
  personResult = {
    ...profile,
    projects: [
      { kind: "project", id: 1, name: "Rover" },
      { kind: "project", id: 3, name: "Lander" },
      { kind: "project", id: 4, name: "Side quest" },
    ],
  };
  await renderMobile(<PersonProfileScreen />);
  expect(await screen.findByText("Rover")).toBeTruthy();
  expect(screen.getByText("Lander")).toBeTruthy();
  expect(screen.getByText("Side quest")).toBeTruthy();
  expect(screen.getByText("directoryProjects")).toBeTruthy();
});

it("opens a listed project and a challenge gallery from the profile (H18)", async () => {
  personResult = {
    ...profile,
    projects: [{ kind: "project", id: 3, name: "Lander" }],
    challenges: [{ id: 9, name: "Space" }],
  };
  await renderMobile(<PersonProfileScreen />);
  await fireEvent.press(await screen.findByRole("link", { name: /Lander/ }));
  expect(mockRouterPush).toHaveBeenCalledWith({
    pathname: "/projects/[id]",
    params: { id: "3", gallery: "1" },
  });
  await fireEvent.press(screen.getByRole("link", { name: /Space/ }));
  expect(mockRouterPush).toHaveBeenCalledWith({
    pathname: "/projects/gallery",
    params: { challengeId: "9" },
  });
});

it("opens the CV straight in Quick Look, with the button busy while it downloads", async () => {
  let finishDownload: (value: { uri: string }) => void = () => undefined;
  mockDownload.mockReturnValue(new Promise((resolve) => (finishDownload = resolve)));
  await renderMobile(<PersonProfileScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "directoryCv" }));
  expect(mockDownload).toHaveBeenCalledWith(
    "https://api.test/api/directory/101/cv",
    expect.anything(),
    expect.objectContaining({ headers: { Cookie: "session=1" } }),
  );
  // No sheet in between: the CV button carries the wait.
  expect(screen.queryByTestId("cv-viewer")).toBeNull();
  expect(screen.getByRole("button", { name: "directoryCv" })).toBeBusy();
  await act(async () => finishDownload({ uri: "file:///cache/viewer/ana-souto-cv.pdf" }));
  await waitFor(() =>
    expect(mockFilePreview.preview).toHaveBeenCalledWith(
      "file:///cache/viewer/ana-souto-cv.pdf",
      "Ana Souto",
    ),
  );
  expect(screen.queryByTestId("cv-viewer")).toBeNull();
  expect(mockShare).not.toHaveBeenCalled();
});

it("shows the CV's rendered pages in the viewer on Android and deletes them on close", async () => {
  const platform = Platform.OS;
  Platform.OS = "android";
  try {
    await renderMobile(<PersonProfileScreen />);
    await fireEvent.press(await screen.findByRole("button", { name: "directoryCv" }));
    expect(await screen.findByTestId("cv-viewer-pdf")).toBeTruthy();
    expect(mockFilePreview.renderPdf).toHaveBeenCalledWith(
      "file:///cache/ana-souto-cv.pdf",
      expect.any(Number),
    );
    expect(screen.getByLabelText("Ana Souto 2/2")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "close" }));
    await waitFor(() => expect(screen.queryByTestId("cv-viewer")).toBeNull());
    expect(mockDeletedDirectories).toContain("file:///cache/pdf-pages-1");
    expect(mockFilePreview.preview).not.toHaveBeenCalled();
  } finally {
    Platform.OS = platform;
  }
});

describe("Android's status bar (H55, #2067)", () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, "OS", "android");
  });
  afterEach(() => jest.restoreAllMocks());

  it("follows the appearance from the first frame and hides only while the photo is open", async () => {
    seedPeople([profile]);
    await renderMobile(<PersonProfileScreen />);
    expect(mockStatusBar.mock.calls[0]?.[0]).toMatchObject({ style: "auto", hidden: false });
    expect(mockSetStatusBarStyle).toHaveBeenCalledWith("auto");
    expect(mockStatusBar).not.toHaveBeenCalledWith(expect.objectContaining({ hidden: true }));

    await fireEvent.press(screen.getByTestId("profile-photo-press"));
    expect(mockStatusBar).toHaveBeenLastCalledWith(expect.objectContaining({ hidden: true }));
  });

  it("asks for a preview's icons in its first commit, over the dark card it opens from", async () => {
    await renderMobile(<PersonProfileScreen preview={{ person: profile, onClose: jest.fn() }} />);
    expect(screen.queryByTestId("person-profile-skeleton")).toBeNull();
    expect(mockSetStatusBarStyle).toHaveBeenCalledWith("auto");
  });

  it("leaves the bar to the page in front", async () => {
    mockFocused = false;
    await renderMobile(<PersonProfileScreen />);
    await screen.findByText("I build rovers.");
    expect(mockStatusBar).not.toHaveBeenCalled();
    expect(mockSetStatusBarStyle).not.toHaveBeenCalled();
  });
});

it("keeps Share when no viewer can open the CV", async () => {
  mockFilePreviewAvailable = false;
  await renderMobile(<PersonProfileScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "directoryCv" }));
  await fireEvent.press(await screen.findByRole("button", { name: "directoryCvShare" }));
  await waitFor(() =>
    expect(mockShare).toHaveBeenCalledWith(
      "file:///cache/ana-souto-cv.pdf",
      expect.objectContaining({ mimeType: "application/pdf" }),
    ),
  );
  expect(screen.getByTestId("cv-viewer")).toBeTruthy();
});

it("shows the not-available state when the CV is gone", async () => {
  mockDownload.mockRejectedValue(new Error("download failed"));
  const fetchSpy = jest.spyOn(globalThis, "fetch").mockResolvedValue({ status: 404 } as Response);
  await renderMobile(<PersonProfileScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "directoryCv" }));
  expect(await screen.findByText("directoryPersonNotFound")).toBeTruthy();
  expect(mockFilePreview.preview).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: "directoryCvShare" })).toBeNull();
  expect(fetchSpy).toHaveBeenCalledWith(
    "https://api.test/api/directory/101/cv",
    expect.objectContaining({ method: "HEAD" }),
  );
  fetchSpy.mockRestore();
});

it("offers a retry when the CV download fails for another reason", async () => {
  mockDownload.mockRejectedValueOnce(new Error("offline"));
  const fetchSpy = jest.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
  await renderMobile(<PersonProfileScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "directoryCv" }));
  expect(await screen.findByText("directoryCvError")).toBeTruthy();
  mockDownload.mockResolvedValue({ uri: "file:///cache/ana-souto-cv.pdf" });
  await fireEvent.press(screen.getByRole("button", { name: "retry" }));
  await waitFor(() =>
    expect(mockFilePreview.preview).toHaveBeenCalledWith(
      "file:///cache/ana-souto-cv.pdf",
      "Ana Souto",
    ),
  );
  // The error sheet gives way to Quick Look.
  await waitFor(() => expect(screen.queryByTestId("cv-viewer")).toBeNull());
  fetchSpy.mockRestore();
});

it("toggles the favorite of the saved entry", async () => {
  await renderMobile(<PersonProfileScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "diaryFavourite" }));
  await waitFor(() =>
    expect(apiFetch).toHaveBeenCalledWith(
      "/api/me/diary/7",
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ starred: true }) }),
    ),
  );
  expect(await screen.findByRole("button", { name: "diaryUnfavourite" })).toBeTruthy();
});

it("offers no favorite for someone who is not in the diary: people get in only by a scan", async () => {
  diary = [];
  await renderMobile(<PersonProfileScreen />);
  expect(await screen.findByText("Ana Souto")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "diaryFavourite" })).toBeNull();
});

it("goes back after removing the person from the diary", async () => {
  mockBack.mockReset();
  jest.spyOn(Alert, "alert").mockImplementation((_title, _body, buttons) => {
    buttons?.find((button) => button.style === "destructive")?.onPress?.();
  });
  await renderMobile(<PersonProfileScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "diaryRemoveFromDiary" }));
  await waitFor(() => expect(mockBack).toHaveBeenCalled());
  expect(apiFetch).toHaveBeenCalledWith(
    "/api/me/diary/7",
    expect.objectContaining({ method: "DELETE" }),
  );
  expect(jest.mocked(apiFetch).mock.calls.map(([path]) => path)).not.toContain(
    "/api/me/diary/people",
  );
});

it("shows one unavailable state for a hidden or unreadable profile", async () => {
  personResult = new ApiError("Person not found", 404);
  await renderMobile(<PersonProfileScreen />);
  expect(await screen.findByText("directoryPersonNotFound")).toBeTruthy();
});

it("opens a mascot like a photo, on its colour (H7, H55)", async () => {
  personResult = { ...profile, photoUrl: null };
  await renderMobile(<PersonProfileScreen />);
  await screen.findByText("Ana Souto");
  const photo = screen.getByTestId("profile-photo", HIDDEN);
  expect(StyleSheet.flatten(photo.props.style).backgroundColor).toBeTruthy();
  expect(within(photo).getByTestId("profile-photo-press", HIDDEN)).toBeTruthy();
  expect(screen.queryByTestId("profile-photo-image", HIDDEN)).toBeNull();
});

it("preserves the rendered profile after refresh fails, then retries without losing it", async () => {
  await renderMobile(<PersonProfileScreen />);
  expect(await screen.findByText("Ana Souto")).toBeTruthy();
  personResult = new Error("offline");
  await fireEvent(screen.getByTestId("person-profile"), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 393, height: 852 } },
  });
  // The pull that opens the photo is also the refresh.
  await act(async () => {
    fireEvent.press(screen.getByTestId("profile-photo-press", HIDDEN));
  });
  expect(await screen.findByText("requestError")).toBeTruthy();
  expect(screen.getByText("Ana Souto")).toBeTruthy();
  expect(screen.getByText("I build rovers.")).toBeTruthy();
  personResult = profile;
  await fireEvent.press(screen.getByRole("button", { name: "retry" }));
  await waitFor(() => expect(screen.queryByText("requestError")).toBeNull());
  expect(screen.getByText("Ana Souto")).toBeTruthy();
});

it.each([
  true,
  false,
])("shows the helper affiliation once, with a company link when available (H63): %s", async (linked) => {
  jest.mocked(apiFetch).mockImplementation(async (path: string) => {
    if (path === "/api/helpdesk/helpers/101")
      return {
        profile: {
          ...profile,
          enterprises: linked ? [{ id: 4, name: "Acme", logoUrl: null }] : [],
        },
        affiliation: "Acme",
        affiliationLogoUrl: null,
        challenges: [],
        availability: [],
        present: false,
        scheduledNow: false,
      };
    return { items: [] };
  });
  await renderMobile(<PersonProfileScreen source="helpDesk" />);
  await screen.findByText("Ana Souto");
  expect(screen.getAllByText("Acme")).toHaveLength(1);
  if (linked) {
    await fireEvent.press(screen.getByRole("button", { name: "Acme" }));
    expect(mockRouterPush).toHaveBeenCalledWith("/companies/4");
  }
});

it("says a helper has not filled in their availability (H62)", async () => {
  jest
    .mocked(apiFetch)
    .mockImplementation(async (path: string) =>
      path === "/api/helpdesk/helpers/101"
        ? { profile, challenges: [], availability: [], scheduledNow: false }
        : { items: [] },
    );
  await renderMobile(<PersonProfileScreen source="helpDesk" />);
  expect(await screen.findByText("helpScheduleEmpty")).toBeTruthy();
  expect(screen.queryByText("helpScheduleNote")).toBeNull();
});

describe("progressive load (#935)", () => {
  const seed = {
    userId: 101,
    displayName: "Ana Souto",
    photoUrl: profile.photoUrl,
    headline: "Robotics engineer",
  };

  function holdProfile() {
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    jest.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path === "/api/directory/101") {
        await held;
        if (personResult instanceof Error) throw personResult;
        return personResult;
      }
      if (path === "/api/me/diary") return { items: diary };
      return undefined;
    });
    return async () => {
      await act(async () => {
        release();
        await held;
      });
    };
  }

  it("draws the seeded header with skeletons before the profile arrives, then the rest", async () => {
    seedPeople([seed]);
    const release = holdProfile();
    await renderMobile(<PersonProfileScreen />);
    expect(screen.getByText("Ana Souto")).toBeTruthy();
    expect(screen.getByText("Robotics engineer")).toBeTruthy();
    expect(screen.getByTestId("profile-photo", HIDDEN)).toBeTruthy();
    expect(screen.getByTestId("person-profile-skeleton")).toBeTruthy();
    expect(screen.queryByText("I build rovers.")).toBeNull();
    // The avatar asks for the same cached photo the list drew.
    expect(
      JSON.stringify(screen.getByTestId("profile-photo-image", HIDDEN).props.source),
    ).toContain(String(profile.photoUrl));

    await release();
    expect(await screen.findByText("I build rovers.")).toBeTruthy();
    expect(screen.queryByTestId("person-profile-skeleton")).toBeNull();
    expect(screen.getAllByText("Ana Souto")).toHaveLength(1);
  });

  it("shows the page's shape, not a loading screen, without a seed", async () => {
    const release = holdProfile();
    await renderMobile(<PersonProfileScreen />);
    expect(screen.getByTestId("person-profile-skeleton")).toBeTruthy();
    expect(screen.queryByText("Ana Souto")).toBeNull();
    await release();
    expect(await screen.findByText("I build rovers.")).toBeTruthy();
  });

  it("keeps the seeded header when the rest fails, with a retry in place of the skeletons", async () => {
    seedPeople([seed]);
    personResult = new Error("offline");
    await renderMobile(<PersonProfileScreen />);
    expect(await screen.findByText("profileRestError")).toBeTruthy();
    expect(screen.getByText("Ana Souto")).toBeTruthy();
    expect(screen.queryByTestId("person-profile-skeleton")).toBeNull();

    personResult = profile;
    await fireEvent.press(screen.getByRole("button", { name: "retry" }));
    expect(await screen.findByText("I build rovers.")).toBeTruthy();
    expect(screen.queryByText("profileRestError")).toBeNull();
  });

  it("offers no retry for a refusal that retrying cannot fix", async () => {
    seedPeople([seed]);
    personResult = new ApiError("Bad request", 400);
    await renderMobile(<PersonProfileScreen />);
    expect(await screen.findByText("Ana Souto")).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId("person-profile-skeleton")).toBeNull());
    expect(screen.queryByRole("button", { name: "retry" })).toBeNull();
  });

  it("keeps the full error without a seed", async () => {
    personResult = new Error("offline");
    await renderMobile(<PersonProfileScreen />);
    expect(await screen.findByText("requestError")).toBeTruthy();
    expect(screen.queryByText("Ana Souto")).toBeNull();
  });

  it("drops the seeded header when the person is not available", async () => {
    seedPeople([seed]);
    personResult = new ApiError("Person not found", 404);
    await renderMobile(<PersonProfileScreen />);
    expect(await screen.findByText("directoryPersonNotFound")).toBeTruthy();
    expect(screen.queryByText("Ana Souto")).toBeNull();
  });

  it("seeds a helper's role from the help desk list until the helper loads (H61)", async () => {
    seedPeople([{ ...seed, roleName: "Mentor" }]);
    jest.mocked(apiFetch).mockImplementation(() => new Promise(() => {}));
    await renderMobile(<PersonProfileScreen source="helpDesk" />);
    expect(screen.getByText("Ana Souto")).toBeTruthy();
    const role = screen.getByTestId("person-profile-role");
    expect(within(role).getByText("Mentor")).toBeTruthy();
    expect(StyleSheet.flatten(role.props.style)).toMatchObject({
      position: "absolute",
      right: bandLead(Dimensions.get("window").width, { left: 0, right: 0 }),
    });
  });

  it("opens a requester's profile from the request's seed (H64)", async () => {
    mockId = "40";
    seedRequester(40, { userId: 202, displayName: "Breixo Proba", photoUrl: null });
    jest.mocked(apiFetch).mockImplementation(() => new Promise(() => {}));
    await renderMobile(<PersonProfileScreen source="requester" />);
    expect(screen.getByText("Breixo Proba")).toBeTruthy();
  });

  it("remembers the loaded profile in memory for the next visit", async () => {
    await renderMobile(<PersonProfileScreen />);
    await screen.findByText("I build rovers.");
    expect(personSeed(101)).toEqual(expect.objectContaining({ displayName: "Ana Souto" }));
  });
});

it("shows three talks, upcoming first, and the rest behind See all (H48)", async () => {
  const talk = (id: number, day: string) => ({
    id,
    title: `Talk ${id}`,
    startsAt: `${day}T10:00:00.000Z`,
    endsAt: `${day}T11:00:00.000Z`,
    location: null,
  });
  personResult = {
    ...profile,
    activities: [
      talk(1, "2020-01-01"),
      talk(2, "2020-01-02"),
      talk(3, "2099-01-01"),
      talk(4, "2019-01-01"),
    ],
  };
  await renderMobile(<PersonProfileScreen />);
  await screen.findByText("Talk 3");
  expect(screen.queryByText("Talk 4")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "listSeeAll" }));
  expect(mockRouterPush).toHaveBeenCalledWith(
    expect.objectContaining({ pathname: "/glass-sheet" }),
  );
});
