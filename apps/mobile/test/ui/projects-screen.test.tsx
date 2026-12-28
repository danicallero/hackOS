import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { ActionSheetIOS, Alert, Dimensions, Platform, View } from "react-native";

let mockParams: Record<string, string> = { id: "5" };
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockReplace = jest.fn();
const mockSetOptions = jest.fn();
jest.mock("react-native-screens/experimental", () => ({
  ScrollViewMarker: ({ children }: { children: unknown }) => {
    const React = jest.requireActual("react");
    if (React.Children.count(children) !== 1)
      throw new Error("ScrollViewMarker requires one child");
    return children;
  },
}));
jest.mock("@/theme/colors", () => ({
  colors: new Proxy({}, { get: (_, name) => (name === "primaryAction" ? "#0057b8" : "#171717") }),
}));
jest.mock("@/lib/server-events", () => ({ subscribeToServerEvent: () => () => {} }));
const mockTint: string | null = null;
jest.mock("@/lib/image-tint", () => ({
  prefetchImageTint: jest.fn(),
  useImageBleed: () => false,
  useImageTint: (uri: string | null | undefined) => ({
    color: uri ? mockTint : null,
    settled: !uri || mockTint !== null,
    fromCache: true,
  }),
}));
const mockBarItemFrame = jest.fn(async () => ({ x: 300, y: 60, width: 44, height: 44 }));
jest.mock("@/modules/fold-region", () => ({
  __esModule: true,
  default: { barItemFrame: () => mockBarItemFrame() },
}));
jest.mock("@/components/form-modal-sections", () => ({
  FormModalShell: ({
    children,
    onSave,
    pending,
    notice,
    visible,
  }: {
    children: unknown;
    onSave: () => void;
    pending: boolean;
    visible: boolean;
    notice?: (top: number) => unknown;
  }) => {
    const React = jest.requireActual("react");
    const { Pressable } = jest.requireActual("react-native");
    if (!visible) return null;
    return React.createElement(
      React.Fragment,
      null,
      children,
      React.createElement(Pressable, {
        accessibilityLabel: "save",
        accessibilityState: { disabled: pending },
        disabled: pending,
        onPress: onSave,
      }),
      notice?.(0),
    );
  },
}));
jest.mock("@/components/header-back-button", () => ({
  EntryBackToolbar: ({ fallback }: { fallback: string }) => {
    const React = jest.requireActual("react");
    const { Pressable, Text } = jest.requireActual("react-native");
    return React.createElement(
      Pressable,
      {
        accessibilityRole: "button",
        accessibilityLabel: "back",
        onPress: () => mockReplace(fallback),
      },
      React.createElement(Text, null, "back"),
    );
  },
}));
jest.mock("expo-router", () => ({
  useScrollToTop: jest.fn(),
  Link: require("./mock-link").makeLink((href: unknown) => mockPush(href)),
  useRouter: () => ({
    push: mockPush,
    back: mockBack,
    canGoBack: () => true,
    replace: mockReplace,
  }),
  useFocusEffect: (callback: () => undefined | (() => void)) => {
    const { useEffect } = jest.requireActual("react");
    useEffect(callback, [callback]);
  },
  useLocalSearchParams: () => mockParams,
  useNavigation: () => ({
    addListener: jest.fn(() => () => {}),
    getParent: () => undefined,
    setOptions: mockSetOptions,
  }),
}));
let mockEditions: unknown[] = [];
jest.mock("@/lib/me-context", () => ({
  useMeContext: () => ({ me: { id: 11 } }),
  useEditionList: () => mockEditions,
}));
jest.mock("@/lib/api", () => ({
  apiFetch: jest.fn(),
  getCurrentSessionCookie: () => "session=1",
  ApiError: class ApiError extends Error {
    status: number;
    details?: unknown;
    constructor(message: string, status: number, _code?: string, details?: unknown) {
      super(message);
      this.status = status;
      this.details = details;
    }
  },
}));
jest.mock("expo-router/stack", () => require("./toolbar-mock").stackWithToolbar());
// The sheet is a route of its own, which this tree does not draw.
jest.mock("@/components/picker-sheet", () => ({
  PickerSheet: ({
    searchPlaceholder,
    children,
  }: {
    searchPlaceholder: string;
    children: (query: string, clearQuery: () => void) => unknown;
  }) => {
    const ReactLib = require("react");
    const Native = require("react-native");
    const [query, setQuery] = ReactLib.useState("");
    return ReactLib.createElement(
      Native.View,
      null,
      ReactLib.createElement(Native.TextInput, {
        accessibilityLabel: searchPlaceholder,
        onChangeText: setQuery,
        value: query,
      }),
      children(query, () => setQuery("")),
    );
  },
}));
let mockGlass = false;
let mockNativePanes = false;
jest.mock("@/components/pane-native-stack", () => ({
  get NATIVE_PANE_STACK() {
    return mockNativePanes;
  },
  PaneNativeStack: ({ children }: { children: unknown }) => children,
}));
afterEach(() => {
  mockGlass = false;
  mockNativePanes = false;
});
jest.mock("@/components/glass-view", () => ({
  isRealLiquidGlassAvailable: () => mockGlass,
  GlassView: ({ children }: { children?: unknown }) => children ?? null,
}));
jest.mock("expo-network", () => ({
  addNetworkStateListener: () => ({ remove: jest.fn() }),
}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("expo-image-picker", () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock("expo-image-manipulator", () => ({
  SaveFormat: { JPEG: "jpeg" },
  ImageManipulator: {
    manipulate: (uri: string) => ({
      resize: jest.fn(),
      renderAsync: async () => ({
        saveAsync: async () => ({ uri: uri.replace(/\.\w+$/, ".jpg") }),
      }),
    }),
  },
}));
const mockFileBytes = jest.fn(async () => new Uint8Array([1, 2, 3]));
jest.mock("expo-file-system", () => ({
  File: class extends Blob {
    uri: string;
    name = "a.png";
    type = "image/png";
    bytes = mockFileBytes;
    constructor(uri: string) {
      super(["png"], { type: "image/png" });
      this.uri = uri;
    }
  },
}));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    language: "en",
    t: (key: string, vars?: Record<string, string>) =>
      key === "projectWinnerOf" || key === "projectAlsoEntered"
        ? `${key}(${Object.values(vars ?? {}).join()})`
        : key,
  }),
}));
jest.mock("@/lib/env", () => ({
  API_URL: "https://api.test",
  EVENT_WEBSITE_URL: "https://event.test",
}));

import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { ChallengeDetailScreen } from "@/components/challenge-detail";
import { DynamicForm } from "@/components/dynamic-form";
import { InviteTeammatesScreen } from "@/components/invite-teammates-screen";
import { MyProjects, ProjectsBesideQueue } from "@/components/my-projects-screen";
import { NewProjectModal } from "@/components/new-project-screen";
import { ProjectChallengesScreen } from "@/components/project-challenges-screen";
import {
  ProjectDetailScreen,
  ProjectEditor,
  ProjectReadView,
} from "@/components/project-detail-screen";
import { clearGallerySnapshots, ProjectGalleryScreen } from "@/components/project-gallery-screen";
import { ProjectInvitesScreen } from "@/components/project-invites-screen";
import { resetStatusNoticeAttempts } from "@/components/status-notice";
import { ApiError, apiFetch } from "@/lib/api";
import { currentError } from "@/lib/error-toast";
import type { NativeProject } from "@/lib/projects";
import { useMyQueue } from "@/lib/use-my-queue";
import { drawnButtons } from "./header-options";
import { FOLDED_DUO, paintedSpan, windowWidth } from "./painted-span";
import { pullToRefresh } from "./pull";
import { renderMobile } from "./render";

const MyProjectsScreen = () => <MyProjects queue={useMyQueue()} />;
const mockApi = apiFetch as jest.Mock;
const project: NativeProject = {
  id: 5,
  name: "Rover",
  submissionStatus: "draft",
  responses: {},
  revision: 0,
  template: [],
  sections: [],
  members: [{ userId: 7, name: "Ana", status: "active", photoUrl: null }],
  challenges: [],
  presentations: [],
};
beforeEach(() => {
  resetStatusNoticeAttempts();
  clearGallerySnapshots();
  mockParams = { id: "5" };
  mockApi.mockReset();
  mockPush.mockReset();
  mockBack.mockReset();
  mockReplace.mockReset();
  mockSetOptions.mockReset();
});
it("hides creation when server policy denies it and links to the invitation inbox (H19)", async () => {
  mockApi.mockImplementation((path: string) => {
    if (path === "/api/me/projects")
      return Promise.resolve({ projects: [project], canCreate: false });
    if (path === "/api/me/projects/invites")
      return Promise.resolve({
        invites: [{ id: 8, projectId: 8, name: "Lander", invitedBy: "Leo" }],
      });
    return Promise.resolve([]);
  });
  await renderMobile(<MyProjectsScreen />);
  expect(await screen.findByText("Rover")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "createProject" })).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "projectInvitations, 1" }));
  expect(mockPush).toHaveBeenCalledWith("/queue/invites");
});

it("accepts an invitation from the inbox and removes its row at once (H19)", async () => {
  mockApi.mockImplementation((path: string) => {
    if (path === "/api/me/projects/invites")
      return Promise.resolve({
        invites: [{ id: 8, projectId: 8, name: "Lander", invitedBy: "Leo" }],
      });
    return Promise.resolve({});
  });
  await renderMobile(<ProjectInvitesScreen />);
  expect(await screen.findByText("projectInvitedBy")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "projectAcceptShort" }));
  expect(screen.queryByText("Lander")).toBeNull();
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/api/me/projects/8/invites/accept",
      expect.objectContaining({ method: "POST" }),
    ),
  );
});

it("shows the server reason when an invitation cannot be accepted and restores the list (H19)", async () => {
  mockApi.mockImplementation((path: string) => {
    if (path === "/api/me/projects/8/invites/accept")
      return Promise.reject(new ApiError("full", 409));
    if (path === "/api/me/projects/invites")
      return Promise.resolve({ invites: [{ id: 8, projectId: 8, name: "Lander" }] });
    return Promise.resolve({});
  });
  await renderMobile(<ProjectInvitesScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "projectAcceptShort" }));
  await waitFor(() => expect(currentError()).toEqual({ message: "projectInviteAnswerError" }));
  expect(await screen.findByText("Lander")).toBeTruthy();
});

it("shows an empty inbox and reads it again on a pull (H19, H55)", async () => {
  mockApi.mockResolvedValue({ invites: [] });
  await renderMobile(<ProjectInvitesScreen />);
  expect(await screen.findByText("projectNoInvites")).toBeTruthy();
  mockApi.mockResolvedValue({ invites: [{ id: 8, projectId: 8, name: "Lander" }] });
  await pullToRefresh();
  expect(await screen.findByText("Lander")).toBeTruthy();
});

it("invites the user to create a first project and opens the creator (H19)", async () => {
  mockApi.mockImplementation((path: string) => {
    if (path === "/api/me/projects") return Promise.resolve({ projects: [], canCreate: true });
    if (path === "/api/me/projects/invites") return Promise.resolve({ invites: [] });
    return Promise.resolve([]);
  });
  await renderMobile(<MyProjectsScreen />);
  expect(await screen.findByText("projectNoProjects")).toBeTruthy();
  expect(screen.getByText("projectNoProjectsDescription")).toBeTruthy();
  expect(screen.queryByLabelText("projectName")).toBeNull();
  // The header's plus and the empty state's button open the same creator.
  await fireEvent.press(screen.getAllByRole("button", { name: "createProject" }).at(-1)!);
  expect(screen.getByLabelText("projectName")).toBeTruthy();
});

describe("an empty list when creating is not offered (H19)", () => {
  const day = 86_400_000;
  const from = (offset: number) => new Date(Date.now() + offset).toISOString();
  const renderEmpty = async (event: object | Error) => {
    mockApi.mockImplementation((path: string) => {
      if (path === "/api/me/projects") return Promise.resolve({ projects: [], canCreate: false });
      if (path === "/api/me/projects/invites") return Promise.resolve({ invites: [] });
      if (path === "/api/public/event")
        return event instanceof Error ? Promise.reject(event) : Promise.resolve(event);
      return Promise.resolve([]);
    });
    await renderMobile(<MyProjectsScreen />);
    expect(await screen.findByText("projectNoProjects")).toBeTruthy();
    expect(screen.queryByText("projectNoProjectsDescription")).toBeNull();
    expect(screen.queryByRole("button", { name: "createProject" })).toBeNull();
  };

  it("says when creation opens", async () => {
    await renderEmpty({ hackingStartsAt: from(day), hackingEndsAt: from(2 * day) });
    expect(await screen.findByText(/projectCreationOpensOn/)).toBeTruthy();
  });

  it("says the deadline has passed", async () => {
    await renderEmpty({ hackingStartsAt: from(-2 * day), hackingEndsAt: from(-day) });
    expect(await screen.findByText(/projectCreationClosed/)).toBeTruthy();
  });

  it.each([
    ["inside the window", { hackingStartsAt: from(-day), hackingEndsAt: from(day) }],
    ["without dates", { hackingStartsAt: null, hackingEndsAt: null }],
    ["when the dates cannot be read", new Error("offline")],
  ])("gives no reason %s", async (_case, event) => {
    await renderEmpty(event);
    expect(await screen.findByText(/projectCreationUnavailable/)).toBeTruthy();
  });
});

it("creates a project from the creator: Create stays disabled until the name is valid (H19)", async () => {
  mockApi.mockImplementation((path: string, init?: { method?: string }) => {
    if (path === "/api/me/projects" && init?.method === "POST") return Promise.resolve({ id: 12 });
    return Promise.resolve({});
  });
  const onCreated = jest.fn();
  await renderMobile(<NewProjectModal visible onClose={jest.fn()} onCreated={onCreated} />);
  const create = () => screen.getByLabelText("save");
  expect(create().props.accessibilityState.disabled).toBe(true);
  expect(screen.getByLabelText("projectName").props.autoFocus).not.toBe(true);
  await fireEvent.changeText(screen.getByLabelText("projectName"), "  ");
  expect(create().props.accessibilityState.disabled).toBe(true);
  await fireEvent.changeText(screen.getByLabelText("projectName"), "Rover");
  expect(create().props.accessibilityState.disabled).toBe(false);
  await fireEvent.press(create());
  expect(mockApi).toHaveBeenCalledWith(
    "/api/me/projects",
    expect.objectContaining({ method: "POST", body: JSON.stringify({ name: "Rover" }) }),
  );
  expect(onCreated).toHaveBeenCalledWith(12);
});

it.each([
  ["ios", mockReplace, mockPush],
  ["android", mockPush, mockReplace],
] as const)("opens the new project and keeps the tabs under it: %s (H19, #1948)", async (os, used, unused) => {
  const platform = jest.replaceProperty(Platform, "OS", os);
  mockPush.mockReset();
  mockApi.mockImplementation((path: string, init?: { method?: string }) => {
    if (path === "/api/me/projects")
      return Promise.resolve(
        init?.method === "POST" ? { id: 12 } : { projects: [], canCreate: true },
      );
    return Promise.resolve({});
  });
  await renderMobile(<MyProjectsScreen />);
  await fireEvent.press((await screen.findAllByText("createProject"))[0]);
  await fireEvent.changeText(screen.getByLabelText("projectName"), "Rover");
  await fireEvent.press(screen.getByLabelText("save"));
  expect(used).toHaveBeenCalledWith("/projects/12");
  expect(unused).not.toHaveBeenCalled();
  platform.restore();
});

it("keeps the creator open and shows the reason when creation fails (H19)", async () => {
  mockApi.mockImplementation((path: string, init?: { method?: string }) => {
    if (path === "/api/me/projects" && init?.method === "POST")
      return Promise.reject(new ApiError("closed", 403));
    return Promise.resolve({});
  });
  const onCreated = jest.fn();
  await renderMobile(<NewProjectModal visible onClose={jest.fn()} onCreated={onCreated} />);
  await fireEvent.changeText(screen.getByLabelText("projectName"), "Rover");
  await fireEvent.press(screen.getByLabelText("save"));
  expect(await screen.findByText("apiErrorForbidden")).toBeTruthy();
  expect(onCreated).not.toHaveBeenCalled();
});

it("shows several projects as compact rows with the state and what needs action (R006, H21)", async () => {
  mockApi.mockImplementation((path: string) => {
    if (path === "/api/me/projects")
      return Promise.resolve({
        projects: [project, { ...project, id: 6, name: "Lander", submissionStatus: "submitted" }],
        canCreate: true,
      });
    if (path === "/api/me/projects/invites") return Promise.resolve({ invites: [] });
    if (path === "/api/queue/me")
      return Promise.resolve([
        {
          entryId: 1,
          repoId: 5,
          challengeTitle: "Space",
          status: "waiting",
          position: 3,
          etaMinutes: 12,
        },
        {
          entryId: 2,
          repoId: 5,
          challengeTitle: "Health",
          status: "called",
          position: null,
          etaMinutes: null,
        },
      ]);
    return Promise.resolve([]);
  });
  await renderMobile(<MyProjectsScreen />);
  expect(await screen.findByRole("button", { name: /queueStatusCalled/ })).toBeTruthy();
  expect(screen.getByText("3rd")).toBeTruthy();
  expect(screen.getByText("projectDraft")).toBeTruthy();
  expect(screen.queryByText("projectSubmitted")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: /^Lander/ }));
  expect(mockPush).toHaveBeenCalledWith("/projects/6");
});

it("offers the way back and no second My queue when that is the page below (H38)", async () => {
  mockApi.mockImplementation(async (path: string) => {
    if (path === "/api/me/projects") return { projects: [project], canCreate: false };
    if (path === "/api/queue/me")
      return [{ entryId: 1, repoId: 5, challengeTitle: "Space", status: "waiting", position: 3 }];
    return { invites: [] };
  });
  await renderMobile(<ProjectsBesideQueue />);
  expect(await screen.findByText("Rover")).toBeTruthy();
  expect(screen.getByRole("button", { name: "back" })).toBeTruthy();
  expect(screen.getByRole("button", { name: "gallery" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "projectQueue" })).toBeNull();
  expect(screen.queryByTestId("coach-mark")).toBeNull();
});

it("points at My queue only once the projects say whether + is there (H38, #1893)", async () => {
  let answer = (_value: unknown) => {};
  mockApi.mockImplementation((path: string) => {
    if (path === "/api/me/projects")
      return new Promise((resolve) => {
        answer = resolve;
      });
    if (path === "/api/me/projects/invites") return Promise.resolve({ invites: [] });
    if (path === "/api/queue/me")
      return Promise.resolve([
        { entryId: 1, repoId: 5, challengeTitle: "Space", status: "waiting", position: 3 },
      ]);
    return Promise.resolve([]);
  });
  mockGlass = true;
  await renderMobile(<MyProjectsScreen />);
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  expect(mockApi.mock.calls.map(([path]) => path)).toContain("/api/queue/me");
  expect(screen.queryByTestId("coach-mark")).toBeNull();
  await act(async () => answer({ projects: [project], canCreate: true }));
  expect(await screen.findByTestId("coach-mark")).toBeTruthy();
});

it("a press while the hint shows does its action once and puts the hint away (H38, H55)", async () => {
  mockApi.mockImplementation((path: string) => {
    if (path === "/api/me/projects")
      return Promise.resolve({ projects: [project], canCreate: true });
    if (path === "/api/me/projects/invites") return Promise.resolve({ invites: [] });
    if (path === "/api/queue/me")
      return Promise.resolve([
        { entryId: 1, repoId: 5, challengeTitle: "Space", status: "waiting", position: 3 },
      ]);
    return Promise.resolve([]);
  });
  mockGlass = true;
  await renderMobile(<MyProjectsScreen />);
  const hint = await screen.findByTestId("coach-mark");
  expect(hint.parent?.props.pointerEvents).toBe("none");
  const now = Date.now();
  const clock = jest.spyOn(Date, "now").mockReturnValue(now + 1000);
  const row = screen.getByRole("button", { name: /^Rover/ });
  await fireEvent(row, "touchStart");
  await fireEvent.press(row);
  clock.mockRestore();
  expect(mockPush).toHaveBeenCalledTimes(1);
  expect(mockPush).toHaveBeenCalledWith("/projects/5");
  expect(screen.queryByTestId("coach-mark")).toBeNull();
});

it("shows winners only from the approved projection and infers no member photos (H18/H60)", async () => {
  await renderMobile(<ProjectReadView project={project} />);
  expect(screen.getByText("Ana")).toBeTruthy();
  expect(screen.queryByRole("image")).toBeNull();
  expect(screen.queryByText(/projectWinner/)).toBeNull();
  await renderMobile(
    <ProjectReadView
      project={{ ...project, winners: [{ challengeId: 9, rank: 1, challengeTitle: "Space" }] }}
    />,
  );
  expect(screen.getAllByText("projectWinner").length).toBeGreaterThan(0);
  expect(screen.getByText("Space")).toBeTruthy();
});
it("asks for the GitHub link only for the team, and shows the repository to the rest (H18)", async () => {
  const githubUrl = "https://github.com/example/rover";
  settle({ "/api/me/projects/5": project });
  const asked = () =>
    jest.mocked(apiFetch).mock.calls.filter(([path]) => path === "/api/me/projects/5/github");
  await renderMobile(
    <ProjectEditor project={{ ...project, githubUrl, isMember: false }} reload={jest.fn()} />,
  );
  expect(asked()).toHaveLength(0);
  expect(screen.getByText("github.com/example/rover")).toBeTruthy();
});
it("washes the project hero in its first image, a toned mesh without one (H48)", async () => {
  const image = {
    objectKey: "k1",
    url: "/api/files/k1",
    fileName: "a.png",
    mimeType: "image/png",
  };
  await renderMobile(<ProjectReadView project={{ ...project, files: [image] }} />);
  expect(JSON.stringify(screen.getByTestId("project-hero-image").props.source)).toContain(
    "/api/files/k1",
  );
  await renderMobile(<ProjectReadView project={project} />);
  expect(screen.queryByTestId("project-hero-image")).toBeNull();
});

describe("project hero (H55, #1894)", () => {
  const phone = Dimensions.get("window");
  const resize = (width: number, height: number) => {
    const metrics = { ...phone, width, height };
    Dimensions.set({ window: metrics, screen: metrics });
  };
  beforeEach(() => mockApi.mockResolvedValue(project));
  afterEach(() => Dimensions.set({ window: phone, screen: phone }));
  const photo = { objectKey: "k1", url: "/api/files/k1", fileName: "a.png", mimeType: "image/png" };
  const winners = [{ challengeId: 9, rank: 1, challengeTitle: "Space" }];
  const screens = {
    editor: (files: (typeof photo)[]) => (
      <ProjectEditor project={{ ...project, files, winners }} reload={jest.fn()} />
    ),
    gallery: (files: (typeof photo)[]) => (
      <ProjectReadView project={{ ...project, files, winners }} />
    ),
  };

  it.each([
    ["editor", "photo", [photo]],
    ["editor", "mesh", []],
    ["gallery", "photo", [photo]],
    ["gallery", "mesh", []],
  ] as const)("reaches the display's edges beside the Duo's side column: %s, %s", async (name, _hero, files) => {
    resize(951, 669);
    const page = { left: 0, right: 84 };
    await renderMobile(screens[name]([...files]), { insets: page });
    expect(paintedSpan("project-hero", 951, page)).toEqual({ left: 0, right: 951 });
  });

  it("runs a challenge's hero under the side column and pads its content once (H45)", async () => {
    resize(951, 669);
    mockParams = { challengeId: "4" };
    mockApi.mockImplementation((path: string) =>
      path === "/api/public/challenges"
        ? Promise.resolve({
            items: [
              {
                id: 4,
                title: { en: "Open data" },
                description: { en: "Build with open data." },
                criteria: null,
                prizes: [],
                enterprise: { id: 1, name: "Gradiant", logoUrl: null, website: null },
              },
            ],
          })
        : Promise.reject(new ApiError("closed", 403)),
    );
    const page = { left: 0, right: 84 };
    await renderMobile(<ChallengeDetailScreen />, { insets: page });
    await screen.findByText("Build with open data.");
    expect(paintedSpan("challenge-hero", 951, page)).toEqual({ left: 0, right: 951 });
    expect(paintedSpan("challenge-detail-content", 951, page)).toEqual({ left: 0, right: 867 });
  });

  it.each([
    "editor",
    "gallery",
  ] as const)("is wider than the reading column on iPad: %s", async (name) => {
    resize(1376, 1032);
    await renderMobile(screens[name]([]));
    expect(paintedSpan("project-hero", 1376)).toEqual({ left: 0, right: 1376 });
  });
});

it("reports a gallery project from a native sheet, never the team's own (H18)", async () => {
  const sheet = jest
    .spyOn(ActionSheetIOS, "showActionSheetWithOptions")
    .mockImplementation((_options, done) => done(1));
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  mockApi.mockResolvedValue({ id: 1, status: "open" });
  await renderMobile(<ProjectReadView project={project} />);
  // A native tag stands for the pressed view, which iPad points the sheet at.
  await fireEvent.press(screen.getByRole("button", { name: "reportContent" }), {
    currentTarget: 7,
  });
  expect(sheet).toHaveBeenCalledTimes(1);
  expect(sheet.mock.calls[0]?.[0]).toMatchObject({ anchor: 7 });
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/api/reports",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ projectId: 5, reason: "harassment" }),
      }),
    ),
  );
  await waitFor(() => expect(alert).toHaveBeenCalledWith("reportSent"));
  sheet.mockRestore();
  alert.mockRestore();
});
it("names the project's edition only when several editions exist", async () => {
  const past = { ...project, edition: { eventKey: "2025", name: "HackUDC 2025" } };
  await renderMobile(<ProjectReadView project={past} />);
  expect(screen.queryByText("HackUDC 2025")).toBeNull();
  mockEditions = [{}, {}];
  await renderMobile(<ProjectReadView project={past} />);
  expect(screen.getByText("HackUDC 2025")).toBeTruthy();
  mockEditions = [];
});

it("opens a teammate's profile only when they are a contact (H18, #935)", async () => {
  mockApi.mockResolvedValue({ items: [{ person: { userId: 2 } }] });
  await renderMobile(
    <ProjectReadView
      project={{
        ...project,
        members: [
          { userId: 2, name: "Contact", status: "active" },
          { userId: 3, name: "Stranger", status: "active" },
        ],
      }}
    />,
  );
  await fireEvent.press(await screen.findByRole("button", { name: /Contact/ }));
  expect(mockPush).toHaveBeenCalledWith("/people/2");
  expect(screen.queryByRole("button", { name: /Stranger/ })).toBeNull();
});
it("names four teammates in full and counts the rest (H18, #1882)", async () => {
  const names = ["Iria", "Xoel", "Julia", "Leo", "Breo", "Uxía"];
  await renderMobile(
    <ProjectReadView
      project={{
        ...project,
        members: names.map((name, index) => ({ userId: index + 1, name, status: "active" })),
      }}
    />,
  );
  const team = screen.getByText("Iria, Xoel, Julia, Leo +2");
  expect(team.props.numberOfLines).toBeUndefined();
  expect(screen.getByLabelText(`projectTeam: ${names.join(", ")}`)).toBeTruthy();
});
it("lists only the members whose public profile shares a name (H18)", async () => {
  const withNames = (...names: (string | null)[]) => (
    <ProjectReadView
      project={{
        ...project,
        members: names.map((name, index) => ({ userId: index + 1, name, status: "active" })),
      }}
    />
  );
  const view = await renderMobile(withNames(null, null, null, null, "Iria"));
  expect(screen.getByText("Iria +1")).toBeTruthy();
  expect(screen.getByText("projectTeam")).toBeTruthy();
  expect(screen.queryByText(/\?/)).toBeNull();
  await view.unmount();

  await renderMobile(withNames(null, null));
  expect(screen.getByLabelText("projectTeam")).toBeTruthy();
  expect(screen.queryByText("projectTeam")).toBeNull();
});
it("offers no report on the team's own project (H18)", async () => {
  await renderMobile(<ProjectReadView project={{ ...project, isMember: true }} />);
  expect(screen.queryByRole("button", { name: "reportContent" })).toBeNull();
});
it("edits shared organizer-defined questions without enforcing required fields on draft (H16/H20)", async () => {
  const change = jest.fn();
  await renderMobile(
    <DynamicForm
      template={[
        {
          key: "story",
          kind: "textarea",
          required: true,
          label: { en: "Story", es: "Historia", gl: "Historia" },
        },
      ]}
      sections={[]}
      responses={{}}
      onChange={change}
    />,
  );
  await fireEvent.changeText(screen.getByLabelText("Story"), "Built a rover");
  expect(change).toHaveBeenCalledWith("story", "Built a rover");
});

it("shows where to enter an empty project answer (H16)", async () => {
  await renderMobile(
    <DynamicForm
      template={
        [
          { key: "demo", kind: "text", label: { en: "Project demo", es: "Demo", gl: "Demo" } },
        ] as NativeProject["template"]
      }
      sections={[]}
      responses={{}}
      onChange={jest.fn()}
    />,
  );
  expect(screen.getByLabelText("Project demo").props.placeholder).toBe("formAnswerPlaceholder");
});

it("explains a blank project name at the field and saves nothing (H20)", async () => {
  mockApi.mockResolvedValue([]);
  await renderMobile(
    <ProjectEditor reload={async () => {}} project={{ ...project, canEdit: true }} />,
  );
  const name = await screen.findByLabelText("projectName");
  await fireEvent.changeText(name, "  ");
  await fireEvent(name, "endEditing");
  expect(screen.queryByText("projectRequired")).toBeNull();
  await fireEvent(name, "submitEditing");
  expect(screen.getByText("projectRequired")).toBeTruthy();
  expect(mockApi.mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(false);
  await fireEvent.changeText(name, "Rover");
  expect(screen.queryByText("projectRequired")).toBeNull();
});

it("saves the name on Done, never on leaving the field (H20)", async () => {
  mockApi.mockResolvedValue([]);
  await renderMobile(
    <ProjectEditor reload={async () => {}} project={{ ...project, canEdit: true }} />,
  );
  const patched = () => mockApi.mock.calls.some(([, init]) => init?.method === "PATCH");
  const name = await screen.findByLabelText("projectName");
  await fireEvent.changeText(name, "Lander");
  await fireEvent(name, "endEditing");
  expect(patched()).toBe(false);
  await fireEvent(name, "submitEditing");
  await waitFor(() => expect(patched()).toBe(true));
});

it("saves the name once when a link takes the page away without `beforeRemove` (H20)", async () => {
  mockApi.mockResolvedValue([]);
  const page = await renderMobile(
    <ProjectEditor reload={async () => {}} project={{ ...project, canEdit: true }} />,
  );
  await fireEvent.changeText(await screen.findByLabelText("projectName"), "Kelp forest");
  const patches = () => mockApi.mock.calls.filter(([, init]) => init?.method === "PATCH");
  expect(patches()).toHaveLength(0);
  await page.unmount();
  await waitFor(() => expect(patches()).toHaveLength(1));
  expect(JSON.stringify(patches()[0])).toContain("Kelp forest");
});

it("locks participant edits and offers no submission when the server closes editing (H17/H20)", async () => {
  mockApi.mockResolvedValue([]);
  await renderMobile(
    <ProjectEditor reload={async () => {}} project={{ ...project, canEdit: false }} />,
  );
  expect(await screen.findByText("projectEditingClosed")).toBeTruthy();
  expect(screen.getByLabelText("projectName").props.editable).toBe(false);
  expect(screen.queryByRole("button", { name: "projectSubmit" })).toBeNull();
});

it("states once that a closed project was sent, under its drawing, with the day (H20)", async () => {
  mockApi.mockResolvedValue([]);
  await renderMobile(
    <ProjectEditor
      reload={async () => {}}
      project={{
        ...project,
        canEdit: false,
        submissionStatus: "submitted",
        submittedAt: "2026-12-27T18:30:00.000Z",
      }}
    />,
  );
  expect(await screen.findByText(/2026/)).toBeTruthy();
  expect(screen.getAllByText("projectEditingClosed")).toHaveLength(1);
});

it("labels a submitted project's action Resubmit and shows the server deadline (H20)", async () => {
  mockApi.mockResolvedValue([]);
  await renderMobile(
    <ProjectEditor
      reload={async () => {}}
      project={{
        ...project,
        canEdit: true,
        canSubmit: true,
        submissionStatus: "submitted",
        submissionsCloseAt: "2026-10-18T10:00:00Z",
      }}
    />,
  );
  expect(await screen.findByRole("button", { name: "projectResubmit" })).toBeTruthy();
  expect(screen.getByText("projectSaved")).toBeTruthy();
  expect(screen.getByText("projectDeadline")).toBeTruthy();
});

it("offers to withdraw a frozen submitted project instead of resubmitting (H20)", async () => {
  mockApi.mockResolvedValue([]);
  await renderMobile(
    <ProjectEditor
      reload={async () => {}}
      project={{
        ...project,
        canEdit: false,
        canSubmit: false,
        canWithdraw: true,
        submissionStatus: "submitted",
      }}
    />,
  );
  expect(await screen.findByRole("button", { name: "projectWithdraw" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "projectResubmit" })).toBeNull();
});

it.each([
  ["is waiting for its turn", undefined],
  ["has won", [{ challengeId: 9, rank: 1 }]],
])("never makes withdrawing the main action of a project that %s (H20, H60)", async (_name, winners) => {
  mockApi.mockResolvedValue([]);
  await renderMobile(
    <ProjectEditor
      reload={async () => {}}
      project={{ ...project, canWithdraw: true, submissionStatus: "submitted", winners }}
    />,
  );
  const withdraw = await screen.findByRole("button", { name: "projectWithdraw" });
  const surface = within(withdraw).getByTestId("tile-surface");
  expect(surface).not.toHaveStyle({ backgroundColor: "#0057b8" });
});

const settle = (overrides: Record<string, unknown>) =>
  mockApi.mockImplementation((path: string) => {
    if (path in overrides) {
      const value = overrides[path];
      return value instanceof Error ? Promise.reject(value) : Promise.resolve(value);
    }
    if (path === "/api/public/challenges") return Promise.resolve({ items: [] });
    return Promise.resolve({});
  });

it("offers no retry when the server denies the audience (H17)", async () => {
  settle({
    "/api/me/projects": new ApiError("forbidden", 403),
    "/api/me/projects/invites": new ApiError("forbidden", 403),
  });
  await renderMobile(<MyProjectsScreen />);
  expect(await screen.findByText("apiErrorForbidden")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "retry" })).toBeNull();
  expect(screen.queryByText("projectNoProjects")).toBeNull();
});

it("keeps projects visible when only the invitation read fails (H19)", async () => {
  settle({
    "/api/me/projects": { projects: [project], canCreate: false },
    "/api/me/projects/invites": new ApiError("boom", 500),
  });
  await renderMobile(<MyProjectsScreen />);
  expect(await screen.findByText("Rover")).toBeTruthy();
  expect(screen.getByText("apiErrorServer")).toBeTruthy();
});

it("uploads an Expo File part and explains a server size rejection (H16)", async () => {
  const append = jest.spyOn(FormData.prototype, "append");
  (DocumentPicker.getDocumentAsync as jest.Mock).mockResolvedValue({
    canceled: false,
    assets: [{ uri: "file:///a.png", name: "a.png", mimeType: "image/png", size: 10 }],
  });
  mockApi.mockImplementation((path: string) => {
    if (path.startsWith("/api/me/projects/5/uploads"))
      return Promise.reject(new ApiError("big", 413));
    if (path === "/api/me/diary") return Promise.resolve({ items: [] });
    return Promise.resolve([]);
  });
  await renderMobile(
    <ProjectEditor
      reload={async () => {}}
      project={{
        ...project,
        canEdit: true,
        template: [
          { key: "logo", kind: "file", label: { en: "Logo", es: "Logo", gl: "Logo" } },
        ] as NativeProject["template"],
      }}
    />,
  );
  await fireEvent.press(await screen.findByRole("button", { name: "projectUpload" }));
  await waitFor(() => expect(currentError()?.message).toBe("projectTooLarge"));
  expect(append).toHaveBeenCalledWith(
    "file",
    expect.objectContaining({ uri: "file:///a.png", bytes: mockFileBytes }),
    "a.png",
  );
  append.mockRestore();
});

it("opens the challenge picker from the editor and disables it when closed (H17/H21)", async () => {
  mockApi.mockResolvedValue({});
  const view = await renderMobile(
    <ProjectEditor
      reload={async () => {}}
      project={{
        ...project,
        canEdit: true,
        challenges: [{ id: 2, title: "Health", mandatory: true }],
      }}
    />,
  );
  expect(await screen.findByText("Health")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "projectAddChallenge" }));
  expect(mockPush).toHaveBeenCalledWith({
    pathname: "/projects/challenges",
    params: { id: "5" },
  });
  await view.unmount();
  await renderMobile(
    <ProjectEditor reload={async () => {}} project={{ ...project, canEdit: false }} />,
  );
  expect(screen.queryByRole("button", { name: "projectAddChallenge" })).toBeNull();
});

const manyChallenges = Array.from({ length: 14 }, (_, index) => ({
  id: index + 1,
  title: `Challenge ${String(index + 1).padStart(2, "0")}`,
}));
const catalogue = {
  items: manyChallenges.map((item) => ({ id: item.id, title: { en: item.title } })),
};
const pickerApi = (
  selected: { id: number; title: string; mandatory?: boolean }[],
  canEdit = true,
) =>
  mockApi.mockImplementation((path: string) => {
    if (path === "/api/public/challenges") return Promise.resolve(catalogue);
    if (path === "/api/me/projects/5")
      return Promise.resolve({ ...project, canEdit, challenges: selected });
    if (path.startsWith("/api/me/projects/5/challenges/")) return Promise.resolve({});
    return Promise.resolve({});
  });

it("pins mandatory challenges, locks them and lists every other challenge (H21)", async () => {
  pickerApi([{ id: 3, title: "Challenge 03", mandatory: true }]);
  await renderMobile(<ProjectChallengesScreen />);
  expect(await screen.findByText("projectRequired")).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Challenge 03" }).props.accessibilityState.disabled,
  ).toBe(true);
  expect(screen.getAllByText(/^Challenge \d\d$/)).toHaveLength(14);
  await fireEvent.press(screen.getByRole("button", { name: "Challenge 03" }));
  expect(mockApi).not.toHaveBeenCalledWith("/api/me/projects/5/challenges/3", expect.anything());
});

it("selects a challenge optimistically and restores it when the server refuses (H21)", async () => {
  pickerApi([]);
  await renderMobile(<ProjectChallengesScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Challenge 07" }));
  expect(mockApi).toHaveBeenCalledWith(
    "/api/me/projects/5/challenges/7",
    expect.objectContaining({ method: "PUT" }),
  );
  mockApi.mockImplementation((path: string) => {
    if (path === "/api/me/projects/5/challenges/8")
      return Promise.reject(new ApiError("closed", 409));
    if (path === "/api/public/challenges") return Promise.resolve(catalogue);
    return Promise.resolve({ ...project, canEdit: true, challenges: [] });
  });
  await fireEvent.press(screen.getByRole("button", { name: "Challenge 08" }));
  await waitFor(() => expect(currentError()?.message).toBe("changesNotSaved"));
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "Challenge 08" }).props.accessibilityState.selected,
    ).toBe(false),
  );
});

it("locks the picker when the server closes editing (H17/H21)", async () => {
  pickerApi([], false);
  await renderMobile(<ProjectChallengesScreen />);
  const row = await screen.findByRole("button", { name: "Challenge 01" });
  expect(row.props.accessibilityState.disabled).toBe(true);
});

it("pulls an empty gallery to read it again (H18, H55)", async () => {
  settle({
    "/api/public/projects?page=1&pageSize=20&search=": {
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    },
  });
  await renderMobile(<ProjectGalleryScreen />);
  expect(await screen.findByText("projectNoProjects")).toBeTruthy();
  const list = screen.getByTestId("gallery-list");
  expect(list.props.scrollEnabled).not.toBe(false);
  const reads = () =>
    mockApi.mock.calls.filter(([path]) => String(path).startsWith("/api/public/projects?")).length;
  const before = reads();
  await pullToRefresh();
  expect(reads()).toBe(before + 1);
});

it("gives the iOS project scroll marker one child (H18)", async () => {
  const previous = process.env.EXPO_OS;
  process.env.EXPO_OS = "ios";
  try {
    await renderMobile(<ProjectReadView project={project} />);
    expect(screen.getAllByText(project.name).length).toBeGreaterThan(0);
  } finally {
    if (previous === undefined) delete process.env.EXPO_OS;
    else process.env.EXPO_OS = previous;
  }
});

it("marks only the gallery projects whose projection carries winners (H18/H60)", async () => {
  settle({
    "/api/public/projects?page=1&pageSize=20&search=": {
      items: [
        {
          ...project,
          challenges: [
            { id: 8, title: "Mars" },
            { id: 9, title: "Space" },
            { id: 10, title: "Moon" },
          ],
          winners: [
            { challengeId: 10, rank: 1, challengeTitle: "Moon" },
            { challengeId: 9, rank: 2, challengeTitle: "Space" },
          ],
        },
        { ...project, id: 6, name: "Lander" },
        { ...project, id: 7, name: "Pathfinder", winners: [{ challengeId: 8, rank: 1 }] },
      ],
      total: 3,
      page: 1,
      pageSize: 20,
    },
  });
  await renderMobile(<ProjectGalleryScreen />);
  // A card on the shelf and a row in the list for each winner, in the order of the gallery and without the place.
  const names = (await screen.findAllByRole("button", { name: /projectWinner/ })).map(
    (node) => node.props.accessibilityLabel,
  );
  expect(names).toHaveLength(4);
  // One phrase for each prize, in the order of the challenges, and apart what else it entered.
  const rover = "Rover, projectWinnerOf(Space), projectWinnerOf(Moon), projectAlsoEntered(Mars)";
  expect(names[0]).toBe(rover);
  expect(names[2]).toBe(rover);
  expect(names[1]).toBe("Pathfinder, projectWinner");
  expect(screen.queryByText(/^[12]$/)).toBeNull();
  expect(screen.getAllByTestId("winner-medal", { includeHiddenElements: true })).toHaveLength(7);
  expect(screen.getByRole("button", { name: /^Lander/ }).props.accessibilityLabel).not.toMatch(
    /projectWinner/,
  );
});

it("lists projects without grouping them under their first challenge (H18)", async () => {
  settle({
    "/api/public/projects?page=1&pageSize=20&search=": {
      items: [
        {
          ...project,
          name: "First project",
          challenges: [
            { id: 1, title: "FOSS" },
            { id: 2, title: "Root 2" },
          ],
        },
        { ...project, id: 6, name: "Second project", challenges: [{ id: 2, title: "Root 2" }] },
      ],
      total: 2,
      page: 1,
      pageSize: 20,
    },
  });
  await renderMobile(<ProjectGalleryScreen />);
  expect(await screen.findByText("First project")).toBeTruthy();
  expect(screen.getByText("Second project")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "FOSS" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Root 2" })).toBeNull();
});

it("gives the winners the display up to its edge beside the Duo's side column (H18, H55, #1916)", async () => {
  mockApi.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 20 });
  const { page, width } = FOLDED_DUO;
  const restore = windowWidth(width);
  await renderMobile(<ProjectGalleryScreen />, { insets: page });
  expect(paintedSpan("gallery-list", width, page)).toEqual({ left: 0, right: width });
  await act(async () => restore());
});

it("gives the gallery the page title every tab has, with a soft scroll edge, not a hard cut (H18)", async () => {
  settle({
    "/api/public/challenges": catalogue,
    "/api/public/projects?page=1&pageSize=20&search=": {
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    },
  });
  mockGlass = true;
  await renderMobile(<ProjectGalleryScreen />);
  const options = mockSetOptions.mock.calls.at(-1)?.[0];
  expect(options.headerLargeTitle).toBe(false);
  expect(screen.getByTestId("page-title")).toBeTruthy();
  expect(options.scrollEdgeEffects).toEqual({ top: "soft" });
  expect(await screen.findByLabelText("projectChallenges")).toBeTruthy();
});

it("keeps the filter and the search over the list they act on, beside a project (H18, H55)", async () => {
  settle({
    "/api/public/challenges": catalogue,
    "/api/public/projects?page=1&pageSize=20&search=": {
      items: [project],
      total: 1,
      page: 1,
      pageSize: 20,
    },
  });
  mockGlass = true;
  mockNativePanes = true;
  const restore = windowWidth(1180);
  await renderMobile(<ProjectGalleryScreen />);
  await screen.findByText("Rover");
  expect(screen.getByTestId("detail-pane")).toBeTruthy();
  const sent = mockSetOptions.mock.calls.map(([options]) => options);
  expect(sent).toContainEqual({ headerSearchBarOptions: undefined, headerShown: false });
  const bar = sent.findLast((options) => options.unstable_headerRightItems);
  expect(bar.headerSearchBarOptions).toBeTruthy();
  expect(bar.unstable_headerRightItems()).toHaveLength(1);
  // The pane's stack has nothing below it, so Back is the page's own.
  await act(async () => bar.unstable_headerLeftItems()[0].onPress());
  expect(mockBack).toHaveBeenCalledTimes(1);
  await act(async () => restore());
});

it("hides gallery retry when the audience is denied (H18)", async () => {
  settle({ "/api/public/projects?page=1&pageSize=20&search=": new ApiError("no", 403) });
  await renderMobile(<ProjectGalleryScreen />);
  expect(await screen.findByText("apiErrorForbidden")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "retry" })).toBeNull();
  expect(screen.queryByText("projectNoProjects")).toBeNull();
});

it("shows when the gallery opens instead of a permission error (H18)", async () => {
  settle({
    "/api/public/projects?page=1&pageSize=20&search=": new ApiError("closed", 403, "forbidden", {
      reason: "gallery_closed",
      opensAt: "2026-10-18T16:00:00Z",
    }),
  });
  await renderMobile(<ProjectGalleryScreen />);
  expect(await screen.findByText("galleryOpensOn")).toBeTruthy();
  expect(screen.queryByText("apiErrorForbidden")).toBeNull();
});

it("opens the gallery filtered to the linked challenge and sends every chosen challenge (H18)", async () => {
  mockParams = { challengeId: "9" };
  settle({
    "/api/public/projects?page=1&pageSize=20&search=&challengeId=9": {
      items: [{ ...project, name: "Filtered" }],
      total: 1,
      page: 1,
      pageSize: 20,
    },
  });
  await renderMobile(<ProjectGalleryScreen />);
  expect(await screen.findByText("Filtered")).toBeTruthy();
  expect(screen.queryByText("projectAllChallenges")).toBeNull();
});

it("clears the challenge filter from an empty gallery (H18)", async () => {
  mockParams = { challengeId: "9" };
  settle({
    "/api/public/projects?page=1&pageSize=20&search=&challengeId=9": {
      items: [],
      total: 0,
      page: 1,
      pageSize: 20,
    },
    "/api/public/projects?page=1&pageSize=20&search=": {
      items: [{ ...project, name: "Available project" }],
      total: 1,
      page: 1,
      pageSize: 20,
    },
  });
  await renderMobile(<ProjectGalleryScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "scheduleFilterClear" }));
  expect(await screen.findByText("Available project")).toBeTruthy();
});

it("matches several chosen challenges against each project when the API filters by one (H18)", async () => {
  mockParams = { challengeId: "9" };
  settle({
    "/api/public/projects?page=1&pageSize=20&search=&challengeId=9": {
      items: [{ ...project, name: "Single" }],
      total: 1,
      page: 1,
      pageSize: 20,
    },
  });
  await renderMobile(<ProjectGalleryScreen />);
  expect(await screen.findByText("Single")).toBeTruthy();
  expect(mockApi).toHaveBeenCalledWith(
    "/api/public/projects?page=1&pageSize=20&search=&challengeId=9",
  );
});

const titles = () => screen.getAllByText(/^Challenge \d\d$/).map((node) => node.props.children);

it("persists a chosen challenge through the API and keeps the catalog order (H20/H21)", async () => {
  // A stateful server: PUT/DELETE change what the next project read returns.
  const server = new Set<number>([3]);
  mockApi.mockImplementation((path: string, init?: { method?: string }) => {
    if (path === "/api/public/challenges") return Promise.resolve(catalogue);
    const change = path.match(/^\/api\/me\/projects\/5\/challenges\/(\d+)$/);
    if (change) {
      if (init?.method === "PUT") server.add(Number(change[1]));
      else server.delete(Number(change[1]));
      return Promise.resolve({});
    }
    if (path === "/api/me/projects/5")
      return Promise.resolve({
        ...project,
        canEdit: true,
        challenges: [...server].map((id) => ({
          id,
          title: `Challenge ${String(id).padStart(2, "0")}`,
          mandatory: id === 3,
        })),
      });
    return Promise.resolve({});
  });
  await renderMobile(<ProjectChallengesScreen />);
  await screen.findByText("projectRequired");
  const before = titles();
  expect(before.slice(0, 3)).toEqual(["Challenge 03", "Challenge 01", "Challenge 02"]);
  await fireEvent.press(screen.getByRole("button", { name: "Challenge 09" }));
  await fireEvent.press(screen.getByRole("button", { name: "Challenge 05" }));
  await waitFor(() => expect([...server].sort()).toEqual([3, 5, 9]));
  expect(titles()).toEqual(before);
  expect(
    screen.getByRole("button", { name: "Challenge 05" }).props.accessibilityState.selected,
  ).toBe(true);
  expect(
    screen.getByRole("button", { name: "Challenge 02" }).props.accessibilityState.selected,
  ).toBe(false);
  await fireEvent.press(screen.getByRole("button", { name: "Challenge 05" }));
  await waitFor(() => expect([...server].sort()).toEqual([3, 9]));
  expect(titles()).toEqual(before);
});

it("reads the real catalog contract: items with localized titles (H20)", async () => {
  mockApi.mockImplementation((path: string) => {
    if (path === "/api/public/challenges")
      return Promise.resolve({ items: [{ id: 4, title: { en: "Space", es: "Espacio" } }] });
    return Promise.resolve({ ...project, canEdit: true, challenges: [] });
  });
  await renderMobile(<ProjectChallengesScreen />);
  expect(await screen.findByRole("button", { name: "Space" })).toBeTruthy();
});

it("opens the invite sheet from the Team section (H19)", async () => {
  mockApi.mockResolvedValue({});
  await renderMobile(
    <ProjectEditor
      reload={async () => {}}
      project={{ ...project, canEdit: true, canInvite: true }}
    />,
  );
  await fireEvent.press(screen.getByRole("button", { name: "projectInvite" }));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/projects/invite", params: { id: "5" } });
});

function sendInvites() {
  return drawnButtons(mockSetOptions.mock.calls.at(-1)?.[0].headerRight)[0]!;
}

it("invites several teammates: each valid email becomes a row, confirm sends them all (H19)", async () => {
  mockApi.mockResolvedValue({});
  await renderMobile(<InviteTeammatesScreen />);
  expect(sendInvites().disabled).toBe(true);
  expect(screen.getByLabelText("projectEmail").props.autoFocus).not.toBe(true);
  await fireEvent.changeText(screen.getByLabelText("projectEmail"), "nope");
  expect(screen.getByRole("button", { name: "add" }).props.accessibilityState.disabled).toBe(true);
  await fireEvent.changeText(screen.getByLabelText("projectEmail"), "leo@example.com");
  await fireEvent.press(screen.getByRole("button", { name: "add" }));
  expect(screen.getByText("leo@example.com")).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText("projectEmail"), "ana@example.com");
  await act(async () => {
    sendInvites().onPress();
  });
  for (const email of ["leo@example.com", "ana@example.com"])
    expect(mockApi).toHaveBeenCalledWith(
      "/api/me/projects/5/invites",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ email }) }),
    );
  expect(mockBack).toHaveBeenCalled();
});

it("keeps only the refused recipient and shows why (H19)", async () => {
  mockApi.mockImplementation((_path: string, init?: { body?: string }) =>
    init?.body?.includes("full@example.com")
      ? Promise.reject(new ApiError("full", 409))
      : Promise.resolve({}),
  );
  await renderMobile(<InviteTeammatesScreen />);
  for (const email of ["ok@example.com", "full@example.com"]) {
    await fireEvent.changeText(screen.getByLabelText("projectEmail"), email);
    await fireEvent.press(screen.getByRole("button", { name: "add" }));
  }
  await act(async () => {
    sendInvites().onPress();
  });
  expect(await screen.findByText("full@example.com")).toBeTruthy();
  expect(screen.queryByText("ok@example.com")).toBeNull();
  expect(screen.getByText("requestError")).toBeTruthy();
  expect(mockBack).not.toHaveBeenCalled();
});

it("leaves a team with the API DELETE contract after confirmation (H19)", async () => {
  mockApi.mockResolvedValue({});
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
  await renderMobile(<ProjectEditor project={project} reload={async () => {}} />);
  await fireEvent.press(screen.getByRole("button", { name: "projectLeave" }));
  const buttons = alert.mock.calls.at(-1)?.[2];
  await act(async () => {
    buttons?.[1].onPress?.();
  });
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/api/me/projects/5/leave",
      expect.objectContaining({ method: "DELETE" }),
    ),
  );
  expect(mockBack).toHaveBeenCalled();
  alert.mockRestore();
});

it("shows photo answers as a carousel that opens full screen (H16)", async () => {
  await renderMobile(
    <DynamicForm
      readOnly
      template={
        [
          { key: "photos", kind: "images", label: { en: "Photos", es: "Fotos", gl: "Fotos" } },
        ] as NativeProject["template"]
      }
      sections={[]}
      responses={{ photos: ["a", "b"] }}
      files={["a", "b"].map((key) => ({
        objectKey: key,
        url: `/f/${key}`,
        fileName: `${key}.jpg`,
        mimeType: "image/jpeg",
      }))}
    />,
  );
  expect(screen.queryByRole("button", { name: "projectAddPhotos" })).toBeNull();
  await fireEvent.press(await screen.findByRole("imagebutton", { name: "Photos, b.jpg" }));
  expect(await screen.findByTestId("photo-carousel")).toBeTruthy();
  expect(screen.getByText("2 / 2")).toBeTruthy();
});

it("suggests diary contacts and invites them by account (H19)", async () => {
  mockApi.mockImplementation((path: string) => {
    if (path === "/api/me/diary")
      return Promise.resolve({
        items: [
          { id: 1, kind: "person", person: { userId: 7, displayName: "Ana", photoUrl: null } },
          { id: 2, kind: "person", person: { userId: 8, displayName: "Leo", photoUrl: null } },
          { id: 3, kind: "sponsor", person: null },
        ],
      });
    if (path === "/api/me/projects/5") return Promise.resolve(project);
    return Promise.resolve({});
  });
  await renderMobile(<InviteTeammatesScreen />);
  // Ana is already on the team, so she remains visible but cannot be invited again.
  expect(await screen.findByText("Leo")).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "Ana, projectContactAlreadyMember" }).props
      .accessibilityState.disabled,
  ).toBe(true);
  await fireEvent.press(screen.getByRole("button", { name: "Leo" }));
  expect(await screen.findByRole("button", { name: "remove Leo" })).toBeTruthy();
  await act(async () => {
    sendInvites().onPress();
  });
  expect(mockApi).toHaveBeenCalledWith(
    "/api/me/projects/5/invites",
    expect.objectContaining({ method: "POST", body: JSON.stringify({ userId: 8 }) }),
  );
});

it("shows contacts without waiting for the project details request (H19)", async () => {
  mockApi.mockImplementation((path: string) => {
    if (path === "/api/me/diary")
      return Promise.resolve({
        items: [
          { id: 2, kind: "person", person: { userId: 8, displayName: "Leo", photoUrl: null } },
        ],
      });
    if (path === "/api/me/projects/5") return new Promise(() => {});
    return Promise.resolve({});
  });
  await renderMobile(<InviteTeammatesScreen />);
  expect(await screen.findByRole("button", { name: "Leo" })).toBeTruthy();
});

it("opens a challenge's public brief instead of the gallery (H45)", async () => {
  mockParams = { challengeId: "4" };
  mockApi.mockImplementation((path: string) => {
    if (path === "/api/public/challenges")
      return Promise.resolve({
        items: [
          {
            id: 4,
            title: { en: "Open data" },
            description: { en: "Build with open data." },
            criteria: { en: "Impact and craft." },
            prizes: [{ name: "Drone" }],
            enterprise: { id: 1, name: "Gradiant", logoUrl: null, website: null },
          },
        ],
      });
    return Promise.reject(new ApiError("closed", 403));
  });
  await renderMobile(<ChallengeDetailScreen />);
  expect(await screen.findByText("Build with open data.")).toBeTruthy();
  expect(screen.getByText("Impact and craft.")).toBeTruthy();
  expect(screen.getByText("Gradiant")).toBeTruthy();
  expect(screen.getByText("Drone")).toBeTruthy();
  // The gallery is closed (403): no dead-end row to it.
  expect(screen.queryByText("challengeProjects")).toBeNull();
});

it("washes the challenge hero in the company logo, blue without one (H45, H44)", async () => {
  mockParams = { challengeId: "4" };
  const serve = (logoUrl: string | null) =>
    mockApi.mockImplementation((path: string) =>
      path === "/api/public/challenges"
        ? Promise.resolve({
            items: [
              {
                id: 4,
                title: { en: "Open data" },
                description: { en: "Build with open data." },
                criteria: null,
                prizes: [],
                enterprise: { id: 1, name: "Gradiant", logoUrl, website: null },
              },
            ],
          })
        : Promise.reject(new ApiError("closed", 403)),
    );
  serve("/api/logo.png");
  await renderMobile(<ChallengeDetailScreen />);
  expect(
    JSON.stringify((await screen.findByTestId("challenge-hero-image")).props.source),
  ).toContain("/api/logo.png");
  serve(null);
  await renderMobile(<ChallengeDetailScreen />);
  await screen.findByText("Build with open data.");
  expect(screen.getByTestId("challenge-hero").props.style).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        experimental_backgroundImage: expect.stringContaining("rgba(0,122,255,0.8)"),
      }),
    ]),
  );
});

it("uploads picked photos one by one and saves them after the editor closes (H16/H20)", async () => {
  (ImagePicker.launchImageLibraryAsync as jest.Mock).mockResolvedValue({
    canceled: false,
    assets: [
      { uri: "file:///one.heic", fileName: "one.heic", width: 100, height: 80 },
      { uri: "file:///two.heic", fileName: "two.heic", width: 100, height: 80 },
    ],
  });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let uploads = 0;
  mockApi.mockImplementation(async (path: string) => {
    if (path.startsWith("/api/me/projects/9/uploads")) {
      uploads += 1;
      if (uploads === 2) await gate;
      return {
        objectKey: `k${uploads}`,
        url: `/f/${uploads}`,
        fileName: `p${uploads}.jpg`,
        mimeType: "image/jpeg",
      };
    }
    if (path === "/api/me/projects/9/draft") return { revision: 1 };
    return { ...project, id: 9 };
  });
  const { rerender } = await renderMobile(
    <ProjectEditor
      reload={async () => {}}
      project={{
        ...project,
        id: 9,
        canEdit: true,
        template: [
          { key: "photos", kind: "images", label: { en: "Photos", es: "Fotos", gl: "Fotos" } },
        ] as NativeProject["template"],
      }}
    />,
  );
  await fireEvent.press(await screen.findByRole("button", { name: "projectAddPhotos" }));
  await waitFor(() => expect(uploads).toBe(2));
  expect(await screen.findByRole("imagebutton", { name: "Photos, p1.jpg" })).toBeTruthy();
  // Leave while the second photo is still uploading.
  await rerender(<View />);
  await act(async () => {
    release();
  });
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/api/me/projects/9/draft",
      expect.objectContaining({
        method: "PUT",
        body: expect.stringContaining('"photos":["k1","k2"]'),
      }),
    ),
  );
  const keys = mockApi.mock.calls
    .filter(([path]) => String(path).startsWith("/api/me/projects/9/uploads"))
    .map(([, init]) => init.headers["Idempotency-Key"]);
  expect(new Set(keys).size).toBe(2);
});

it("selects catalog values and proposes several values as arrays (H16)", async () => {
  const changed = jest.fn();
  mockApi.mockImplementation(async (path: string, init?: RequestInit) =>
    path.endsWith("/proposals")
      ? { id: 3, name: JSON.parse(String(init?.body)).name }
      : {
          items: [
            { id: 1, name: "React" },
            { id: 2, name: "TypeScript" },
          ],
        },
  );
  await renderMobile(
    <DynamicForm
      template={[
        {
          key: "tech",
          kind: "library",
          library_id: "11111111-1111-4111-8111-111111111111",
          label: { en: "Technologies", es: "Tecnologías", gl: "Tecnoloxías" },
          required: false,
        },
      ]}
      sections={[]}
      responses={{ tech: ["React"] }}
      onChange={changed}
    />,
  );
  await fireEvent.press(screen.getByRole("button", { name: "Technologies" }));
  await waitFor(() => expect(screen.getByText("TypeScript")).toBeTruthy());
  await fireEvent.press(screen.getByRole("checkbox", { name: "TypeScript" }));
  expect(changed).toHaveBeenLastCalledWith("tech", ["React", "TypeScript"]);
  await fireEvent.changeText(screen.getByLabelText("fieldLibrarySearch"), "Rust");
  await fireEvent.press(screen.getByRole("button", { name: "fieldLibraryAdd" }));
  await waitFor(() => expect(changed).toHaveBeenLastCalledWith("tech", ["React", "Rust"]));
  await fireEvent.changeText(screen.getByLabelText("fieldLibrarySearch"), "Go");
  await fireEvent.press(screen.getByRole("button", { name: "fieldLibraryAdd" }));
  await waitFor(() => expect(changed).toHaveBeenLastCalledWith("tech", ["React", "Go"]));
});

it("shows retryable feedback for an incomplete project instead of rendering the editor (H20)", async () => {
  mockApi.mockResolvedValue({ items: [], success: true });
  await renderMobile(<ProjectDetailScreen />);
  expect(await screen.findByText("requestError")).toBeTruthy();
  mockApi.mockResolvedValue(project);
  await fireEvent.press(screen.getByRole("button", { name: "retry" }));
  expect(await screen.findByDisplayValue("Rover")).toBeTruthy();
});

it("keeps the gallery back destination while a project loads or fails (H18, H55)", async () => {
  mockParams = { id: "5", gallery: "1" };
  mockApi.mockReturnValue(new Promise(() => {}));
  await renderMobile(<ProjectDetailScreen />);
  await fireEvent.press(screen.getByRole("button", { name: "back" }));
  expect(mockReplace).toHaveBeenCalledWith("/projects/gallery");
});

it("keeps a way back on public project reads and final errors (H18, H55)", async () => {
  mockParams = { id: "5", gallery: "1" };
  mockApi.mockResolvedValue(project);
  const view = await renderMobile(<ProjectDetailScreen />);
  expect(await screen.findByText("projectTeam")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "back" }));
  expect(mockReplace).toHaveBeenCalledWith("/projects/gallery");
  await view.unmount();

  mockApi.mockRejectedValue(new ApiError("denied", 403));
  await renderMobile(<ProjectDetailScreen />);
  expect(await screen.findByText("apiErrorForbidden")).toBeTruthy();
  expect(screen.getByRole("button", { name: "back" })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "retry" })).toBeNull();
});

it("leaves embedded project navigation with its owning pane (H18, H55)", async () => {
  mockApi.mockResolvedValue(project);
  await renderMobile(<ProjectDetailScreen embedded id="5" gallery="1" />);
  expect(await screen.findByText("projectTeam")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "back" })).toBeNull();
});

it("keeps a failed invitation fetch distinct from empty and recovers with Retry", async () => {
  mockApi.mockRejectedValueOnce(new Error("offline"));
  await renderMobile(<ProjectInvitesScreen />);
  expect(await screen.findByText("requestError")).toBeTruthy();
  expect(screen.queryByText("projectNoInvites")).toBeNull();
  expect(screen.queryByRole("progressbar")).toBeNull();
  mockApi.mockResolvedValueOnce({ invites: [] });
  await fireEvent.press(screen.getByRole("button", { name: "retry" }));
  expect(await screen.findByText("projectNoInvites")).toBeTruthy();
  expect(screen.queryByText("requestError")).toBeNull();
});

it("shows retry instead of endless loading when challenge selection cannot load", async () => {
  mockApi.mockRejectedValue(new Error("offline"));
  await renderMobile(<ProjectChallengesScreen />);
  expect(await screen.findByRole("button", { name: "retry" })).toBeTruthy();
  expect(screen.queryByRole("progressbar")).toBeNull();
  expect(screen.queryByText("projectNoProjects")).toBeNull();
});

it("distinguishes challenge fetch failure from a missing challenge", async () => {
  mockParams = { challengeId: "2" };
  mockApi.mockRejectedValue(new Error("offline"));
  await renderMobile(<ChallengeDetailScreen />);
  expect(await screen.findByRole("button", { name: "retry" })).toBeTruthy();
  expect(screen.queryByText("challengeNotFound")).toBeNull();
});

it("lists only the challenges until the judging starts, with one note under them (H38)", async () => {
  const challenges = ["Space", "Health"].map((title, index) => ({ id: index + 1, title }));
  const open = async (place: object) => {
    mockApi.mockImplementation(async (path: string) =>
      path === "/api/queue/me"
        ? challenges.map(({ id, title }) => ({
            entryId: id,
            repoId: project.id,
            challengeId: id,
            challengeTitle: title,
            status: "waiting",
            position: null,
            etaMinutes: null,
            ...place,
          }))
        : [],
    );
    return renderMobile(
      <ProjectEditor
        reload={async () => {}}
        project={{
          ...project,
          isMember: true,
          submissionStatus: "submitted",
          challenges,
          presentations: challenges.map((item) => ({
            ...item,
            status: "waiting",
            position: null,
          })),
        }}
      />,
    );
  };
  const before = await open({ hidden: { startsAt: null } });
  expect(await screen.findAllByTestId("queue-hidden")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Space" })).toBeTruthy();
  expect(screen.queryByText("queueStatusWaiting")).toBeNull();
  await before.unmount();
  await open({ hidden: null, position: 4 });
  expect(await screen.findAllByText("4th")).toHaveLength(2);
  expect(screen.queryByTestId("queue-hidden")).toBeNull();
});

it.each([
  1, 2, 5,
])("gives each of %i challenges its own row, and a state only once it has one (H19-H21, H38)", async (count) => {
  mockApi.mockResolvedValue([]);
  const challenges = Array.from({ length: count }, (_, index) => ({
    id: index + 1,
    title: `A rather long challenge name number ${index + 1} that wraps`,
  }));
  await renderMobile(
    <ProjectEditor
      reload={async () => {}}
      project={{
        ...project,
        canEdit: true,
        challenges,
        presentations: [{ id: 1, title: challenges[0].title, status: "called", position: null }],
      }}
    />,
  );
  expect(await screen.findByText(challenges[0].title)).toBeTruthy();
  expect(screen.getByText(/queueStatusCalled/)).toBeTruthy();
  // Once, at the top of the page: repeated on each row it says nothing.
  expect(screen.getAllByText("projectDraft")).toHaveLength(1);
  expect(screen.getAllByText(/A rather long challenge name/)).toHaveLength(count);
  expect(screen.getAllByLabelText("projectName")).toHaveLength(1);
});

it("names the door a called challenge waits at, from the queue entries (H29)", async () => {
  mockApi.mockImplementation(async (path: string) =>
    path === "/api/queue/me"
      ? [
          {
            entryId: 1,
            repoId: project.id,
            challengeTitle: "Space",
            status: "called",
            position: null,
            etaMinutes: null,
            room: { name: "2.4", location: "Floor 2" },
          },
        ]
      : [],
  );
  await renderMobile(
    <ProjectEditor
      reload={async () => {}}
      project={{
        ...project,
        isMember: true,
        canEdit: true,
        challenges: [{ id: 1, title: "Space", mandatory: false }],
        presentations: [{ id: 1, title: "Space", status: "called", position: null }],
      }}
    />,
  );
  expect(await screen.findByText("queueStatusCalled, 2.4")).toBeTruthy();
});

it("writes that a project is a draft under its name (H20)", async () => {
  const { ProjectRow } = require("@/components/project-ui");
  const row = (draft: boolean) => (
    <ProjectRow name="Atlas" label="Draft" draft={draft} queues={[]} onPress={() => {}} />
  );
  const view = await renderMobile(row(true));
  expect(view.getByText("Draft")).toBeTruthy();
  await view.rerender(row(false));
  expect(view.queryByText("Draft")).toBeNull();
  expect(view.getByRole("button").props.accessibilityLabel).toBe("Atlas, Draft");
});

it("puts each place beside the challenge it is for, with the time left (H38)", async () => {
  const { ProjectRow } = require("@/components/project-ui");
  const { queuePlaceOf } = require("@/lib/projects");
  const t = (key: string, vars?: Record<string, string>) => vars?.room ?? key;
  const at = { now: 0, clock: String };
  const view = await renderMobile(
    <ProjectRow
      name="Atlas"
      leading={<View />}
      subtitle="Next"
      queues={[
        {
          id: 1,
          title: "FOSS",
          label: "Door 2.4",
          place: queuePlaceOf({ status: "called", room: { name: "2.4" } }, at, t),
        },
        {
          id: 2,
          title: "Space",
          label: "Position 2, ~20 min",
          place: queuePlaceOf({ status: "waiting", position: 2, etaMinutes: 20, readAt: 0 }, at, t),
        },
      ]}
      onPress={() => {}}
    />,
  );
  for (const text of ["FOSS", "Space", "2nd", "queueEtaMinutes"])
    expect(view.getByText(text).props.numberOfLines).toBe(1);
  expect(view.getByText("2.4")).toBeTruthy();
  expect(view.getByRole("button").props.accessibilityLabel).toBe(
    "Atlas, Next, FOSS, Door 2.4, Space, Position 2, ~20 min",
  );
});

it("cuts the challenges under a project to one line, but not with large text (H18, H55)", async () => {
  const { ProjectRow } = require("@/components/project-ui");
  const before = Dimensions.get("window");
  const linesAt = async (fontScale: number) => {
    const metrics = { ...before, fontScale };
    Dimensions.set({ window: metrics, screen: metrics });
    const view = await renderMobile(
      <ProjectRow name="Atlas" leading={<View />} subtitle="Space" onPress={() => {}} />,
    );
    const lines = view.getByText("Space").props.numberOfLines;
    await view.unmount();
    return lines;
  };
  expect(await linesAt(1)).toBe(1);
  expect(await linesAt(2)).toBeUndefined();
  Dimensions.set({ window: before, screen: before });
});

it("times the compact bar title by the large name's screen position (H19)", () => {
  const { nameReveal } = require("@/components/floating-title");
  const barCentre = 69;
  const height = 34;
  // Far below the bar, then half a name-height below its centre: not started.
  expect(nameReveal(485, height, barCentre)).toBe(0);
  expect(nameReveal(barCentre + height / 2, height, barCentre)).toBe(0);
  // Level with the back button's centre: halfway.
  expect(nameReveal(barCentre, height, barCentre)).toBeCloseTo(0.5, 5);
  // Half a name-height above: the bar title has fully taken over.
  expect(nameReveal(barCentre - height / 2, height, barCentre)).toBe(1);
  expect(nameReveal(0, height, barCentre)).toBe(1);
  expect(nameReveal(300, 0, barCentre)).toBe(0);
});
