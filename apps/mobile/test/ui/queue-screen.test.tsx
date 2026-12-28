import { act, screen, userEvent, waitFor } from "@testing-library/react-native";
import {
  AppState,
  Dimensions,
  Linking,
  type StyleProp,
  StyleSheet,
  type TextStyle,
  type ViewStyle,
} from "react-native";

let mockData: unknown[] | null = [];
let mockLoading = false;
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useFocusEffect: () => {},
  useNavigation: () => ({ getState: () => ({ index: 1 }) }),
  useRouter: () => ({ back: jest.fn(), push: mockPush }),
  useScrollToTop: () => {},
}));
jest.mock("expo-router/stack", () => ({
  Stack: { Screen: () => null, Toolbar: Object.assign(() => null, { Button: () => null }) },
}));
jest.mock("@/components/header-back-button", () => ({ EntryBackToolbar: () => null }));
const mockRowProps: { step: string; item: unknown }[] = [];
jest.mock("@/components/queue-row", () => {
  const actual = jest.requireActual("@/components/queue-row");
  const { createElement } = jest.requireActual("react");
  return {
    ...actual,
    QueueRow: (props: { step: string; item: unknown }) => {
      mockRowProps.push(props);
      return createElement(actual.QueueRow, props);
    },
  };
});
jest.mock("@/components/RequestFeedback", () => ({ RequestFeedback: () => null }));
jest.mock("@/components/stale-data-banner", () => ({ StaleDataBanner: () => null }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));
jest.mock("@/lib/haptics", () => require("./haptics-mock").hapticsMock());
jest.mock("@/lib/me-context", () => ({ useMeContext: () => ({ me: { id: 1 } }) }));
let mockPermission = { status: "granted", canAskAgain: true };
const mockAsk = jest.fn(async (_options: unknown) => mockPermission);
const mockRegister = jest.fn(async (_userId: number) => undefined);
jest.mock("@/lib/push", () => ({
  notificationPermission: (options: unknown) => mockAsk(options),
  registerForPushNotifications: (userId: number) => mockRegister(userId),
}));
jest.mock("@/lib/notification-events", () => ({ subscribeToCategory: () => () => {} }));
jest.mock("@/lib/router-tabs-inset", () => ({ useRouterTabBarScrollBottomInset: () => 0 }));
jest.mock("@/lib/server-events", () => ({
  subscribeToServerEvent: () => () => {},
  isServerEventConnected: () => false,
}));
jest.mock("@/lib/use-android-top-inset", () => ({ useAndroidTopInset: () => 0 }));
jest.mock("@/lib/use-cached-api", () => ({
  useCachedApi: () => ({
    data: mockData,
    error: null,
    load: jest.fn(),
    loading: mockLoading,
    staleSince: null,
  }),
}));

jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#171717" }) }));

import { QUEUE_STEP_ORDER } from "@hackos/shared/queue-ladder";
import QueueScreen, { QueueReveal } from "@/components/my-queue-screen";
import { QUEUE_TUTORIAL_STEPS, QueueTutorial, sampleQueueEntry } from "@/components/queue-tutorial";
import { resetStatusNoticeAttempts } from "@/components/status-notice";
import { SurfaceInsetsContext } from "@/lib/vertical-bar-edge";
import { readingColumn } from "@/theme/layout-participant";
import { renderMobile } from "./render";

const room = (id: number, name: string) => ({ id, name, location: "Floor 2" });

const entry = (id: number, status: string, extra: Record<string, unknown> = {}) => ({
  entryId: id,
  repoId: 100 + id,
  challengeTitle: `Challenge ${id}`,
  repoName: `Project ${id}`,
  status,
  position: status === "waiting" ? id : null,
  etaMinutes: status === "waiting" ? 10 * id : null,
  readAt: Date.now(),
  room: null,
  rooms: [room(1, "2.4")],
  ...extra,
});

describe("My queue (H29, H30, H31, H38)", () => {
  beforeEach(() => {
    mockData = [];
    mockLoading = false;
  });

  it("opens the tutorial only when help is requested", async () => {
    const view = await renderMobile(<QueueScreen contentTopInset={0} />);
    expect(screen.queryByText("Present to the judges")).toBeNull();
    await view.unmount();
    await renderMobile(<QueueScreen contentTopInset={0} helpRequest={1} />);
    expect(screen.getByText("Present to the judges")).toBeTruthy();
  });

  it("leads with the position, the project and its challenge, and labels the wait an estimate", async () => {
    mockData = [entry(3, "waiting")];
    await renderMobile(<QueueScreen contentTopInset={0} />);
    expect(screen.getByText("3")).toBeTruthy();
    expect(screen.getByText("Project 3")).toBeTruthy();
    expect(screen.getByText("Challenge 3")).toBeTruthy();
    expect(screen.getByText(/^Wait ~30 min, around \d\d:\d[05]/)).toBeTruthy();
    expect(screen.getByText("Waiting")).toBeTruthy();
    expect(screen.getByText("Position")).toBeTruthy();
  });

  it("says once when the places will be shown, with the challenges but no number or room", async () => {
    const hidden = { hidden: { startsAt: "2027-01-10T09:00:00.000Z" } };
    const nothing = { position: null, etaMinutes: null, rooms: [], ...hidden };
    mockData = [entry(1, "waiting", nothing), entry(2, "waiting", nothing)];
    await renderMobile(<QueueScreen contentTopInset={0} />);
    expect(screen.getAllByText(/^You'll see your turn on Sunday 10 at \d/)).toHaveLength(1);
    expect(screen.getByText("Challenge 1")).toBeTruthy();
    expect(screen.getByText("Challenge 2")).toBeTruthy();
    expect(screen.queryByTestId("queue-position")).toBeNull();
    expect(screen.queryByText(/~|2\.4/)).toBeNull();
  });

  it("shows one card per project and challenge, the door first and judged teams last", async () => {
    mockData = [
      entry(1, "waiting"),
      entry(2, "completed"),
      entry(3, "called", { room: room(9, "Room 2.4") }),
      entry(4, "waiting"),
    ];
    await renderMobile(<QueueScreen contentTopInset={0} />);
    expect(screen.getByText("Go to the door")).toBeTruthy();
    expect(screen.getByText("Room 2.4")).toBeTruthy();
    expect(screen.getByText("Floor 2")).toBeTruthy();
    expect(screen.getByText("Wait outside. Do not enter yet.")).toBeTruthy();
    expect(screen.getByText("Challenge 3")).toBeTruthy();
    expect(screen.getByText("1")).toBeTruthy();
    expect(screen.getByText("4")).toBeTruthy();
    const names = screen.getAllByText(/^Project \d$/).map((node) => node.props.children);
    expect(names).toEqual(["Project 3", "Project 1", "Project 4", "Project 2"]);
  });

  it("makes the room the card's largest text, then the challenge, then the project", async () => {
    mockData = [entry(1, "called", { room: room(9, "Room 2.4") })];
    await renderMobile(<QueueScreen contentTopInset={0} />);
    const size = (text: string) =>
      (StyleSheet.flatten(screen.getByText(text).props.style) as TextStyle).fontSize ?? 0;
    expect(size("Room 2.4")).toBeGreaterThan(size("Challenge 1"));
    expect(size("Challenge 1")).toBeGreaterThan(size("Project 1"));
    expect(screen.getByLabelText(/Project 1, Challenge 1.*Wait outside/)).toBeTruthy();
  });

  it("names a single possible room as where the team will present", async () => {
    mockData = [entry(1, "waiting")];
    await renderMobile(<QueueScreen contentTopInset={0} />);
    expect(screen.getByText("You present in 2.4")).toBeTruthy();
  });

  it("lists every possible room on each waiting row", async () => {
    const rooms = [room(1, "2.0"), room(2, "2.1"), room(3, "2.4")];
    mockData = [
      entry(1, "waiting", { rooms, challengeTitle: "Shared" }),
      entry(2, "waiting", { rooms, challengeTitle: "Shared" }),
    ];
    await renderMobile(<QueueScreen contentTopInset={0} />);
    expect(screen.getAllByText("Possible rooms: 2.0, 2.1, 2.4")).toHaveLength(2);
  });

  it("every entry shows its position in the same fixed column", async () => {
    mockData = [entry(1, "waiting"), entry(2, "waiting")];
    await renderMobile(<QueueScreen contentTopInset={0} />);
    expect(screen.getByText("1")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
  });

  it("keeps the position column and figure size fixed for one to three digits", async () => {
    mockData = [1, 2, 10, 20, 100, 1000].map((position, index) =>
      entry(index + 1, "waiting", { position }),
    );
    await renderMobile(<QueueScreen contentTopInset={0} />);
    const figures = screen.getAllByTestId("queue-position");
    const flat = (node: { props: Record<string, unknown> }): ViewStyle & TextStyle =>
      StyleSheet.flatten(node.props.style as StyleProp<ViewStyle & TextStyle>);
    const sizes = figures.map((figure) => flat(figure).fontSize);
    expect(new Set(sizes.slice(0, 5)).size).toBe(1);
    expect(flat(figures[5]).fontSize).toBeLessThan(sizes[0] ?? 0);
    const widths = screen.getAllByTestId("queue-lead").map((lead) => flat(lead).width);
    expect(new Set(widths).size).toBe(1);
    expect(flat(figures[0]).fontVariant).toEqual(["tabular-nums"]);
    for (const figure of figures) {
      const style = flat(figure);
      expect(style.lineHeight).toBeGreaterThanOrEqual((style.fontSize ?? 0) * 1.15);
      expect(style.height).toBeUndefined();
    }
  });

  it("pins the figure and caption sizes by digit count, with no shrink-to-fit", async () => {
    const positions = [1, 2, 10, 100, 1000];
    mockData = positions.map((position, index) => entry(index + 1, "waiting", { position }));
    await renderMobile(<QueueScreen contentTopInset={0} />);
    const figures = screen.getAllByTestId("queue-position");
    const captions = screen.getAllByText("Position");
    expect(figures).toHaveLength(5);
    expect(captions).toHaveLength(5);
    for (const node of [...figures, ...captions]) {
      expect(node.props.adjustsFontSizeToFit).toBeUndefined();
      expect(node.props.minimumFontScale).toBeUndefined();
      expect(node.props.numberOfLines).toBe(1);
    }
    const size = (node: { props: Record<string, unknown> }) =>
      (StyleSheet.flatten(node.props.style as StyleProp<TextStyle>) as TextStyle).fontSize;
    expect(figures.map(size)).toEqual([34, 34, 34, 34, 28]);
    expect(new Set(captions.map(size))).toEqual(new Set([12]));
  });

  it("keeps the lead column identical for a position and for a state symbol", async () => {
    mockData = [entry(1, "waiting"), entry(2, "completed")];
    await renderMobile(<QueueScreen contentTopInset={0} />);
    const widths = screen
      .getAllByTestId("queue-lead")
      .map((lead) => StyleSheet.flatten(lead.props.style as StyleProp<ViewStyle>).width);
    expect(widths).toHaveLength(2);
    expect(new Set(widths).size).toBe(1);
  });

  it("is headed by the drawing of the most urgent turn only (H55)", async () => {
    mockData = [entry(1, "waiting"), entry(2, "called"), entry(3, "completed")];
    await renderMobile(<QueueScreen contentTopInset={0} />);
    const drawings = screen.getAllByTestId(/^empty-art-/, { includeHiddenElements: true });
    expect(drawings.map((drawing) => drawing.props.testID)).toEqual(["empty-art-queueGoToDoor"]);
  });

  it("tells a team being presented where it is", async () => {
    mockData = [entry(1, "presenting", { room: room(1, "2.4") })];
    await renderMobile(<QueueScreen contentTopInset={0} />);
    expect(screen.getByText("Presenting")).toBeTruthy();
    expect(screen.getByText("2.4")).toBeTruthy();
    expect(screen.queryByTestId("queue-position")).toBeNull();
  });

  it("explains an empty queue", async () => {
    await renderMobile(<QueueScreen contentTopInset={0} />);
    expect(screen.getByText("Not in a queue")).toBeTruthy();
  });

  it("holds the place of the cards while loading", async () => {
    mockData = null;
    mockLoading = true;
    await renderMobile(<QueueScreen contentTopInset={0} />);
    expect(screen.getByTestId("queue-skeleton")).toBeTruthy();
    expect(screen.queryByText("Not in a queue")).toBeNull();
  });
});

describe("notifications off while a team waits (H29, H51)", () => {
  const OFF = "Notifications are off";
  let resume: ((state: string) => void)[] = [];
  beforeEach(() => {
    mockLoading = false;
    mockData = [entry(1, "waiting")];
    mockPermission = { status: "denied", canAskAgain: false };
    mockAsk.mockClear();
    resetStatusNoticeAttempts();
    mockRegister.mockClear();
    resume = [];
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
      resume.push(listener as (state: string) => void);
      return { remove: jest.fn() } as never;
    });
  });
  afterEach(() => jest.restoreAllMocks());

  it("says nothing when they are on", async () => {
    mockPermission = { status: "granted", canAskAgain: true };
    await renderMobile(<QueueScreen contentTopInset={0} />);
    expect(mockAsk).toHaveBeenCalledWith({ prompt: false });
    expect(screen.queryByText(OFF)).toBeNull();
  });

  it.each([
    "called",
    "presenting",
    "completed",
  ])("says nothing when no team is waiting (%s)", async (status) => {
    mockData = [entry(1, status, { room: room(9, "Room 2.4") })];
    await renderMobile(<QueueScreen contentTopInset={0} />);
    expect(screen.queryByText(OFF)).toBeNull();
    expect(mockAsk).not.toHaveBeenCalled();
  });

  it("opens the settings when refused, and goes away on coming back with them on", async () => {
    const open = jest.spyOn(Linking, "openSettings").mockResolvedValue();
    await renderMobile(<QueueScreen contentTopInset={0} />);
    expect(await screen.findByText(OFF)).toBeTruthy();
    await userEvent.setup().press(screen.getByRole("button", { name: "Open Settings" }));
    expect(open).toHaveBeenCalled();

    mockPermission = { status: "granted", canAskAgain: true };
    await act(async () => {
      for (const listener of resume) listener("active");
    });
    expect(screen.queryByText(OFF)).toBeNull();
    expect(mockRegister).toHaveBeenCalledWith(1);
  });

  it("asks when the system still allows it, and goes away on a yes", async () => {
    mockPermission = { status: "undetermined", canAskAgain: true };
    await renderMobile(<QueueScreen contentTopInset={0} />);
    const button = await screen.findByRole("button", { name: "Turn on" });
    expect(mockAsk).not.toHaveBeenCalledWith({ prompt: "again" });
    mockPermission = { status: "granted", canAskAgain: true };
    await userEvent.setup().press(button);
    await waitFor(() => expect(screen.queryByText(OFF)).toBeNull());
    expect(mockAsk).toHaveBeenCalledWith({ prompt: "again" });
    expect(mockRegister).toHaveBeenCalledWith(1);
  });

  it("sends a refusal to the settings", async () => {
    mockPermission = { status: "undetermined", canAskAgain: true };
    await renderMobile(<QueueScreen contentTopInset={0} />);
    const button = await screen.findByRole("button", { name: "Turn on" });
    mockPermission = { status: "denied", canAskAgain: false };
    await userEvent.setup().press(button);
    expect(await screen.findByRole("button", { name: "Open Settings" })).toBeTruthy();
  });
});

describe("queue tutorial (H38)", () => {
  const next = (user: ReturnType<typeof userEvent.setup>) =>
    user.press(screen.getByRole("button", { name: "Next" }));

  it("draws the real row or card for each ladder state it teaches", async () => {
    const user = userEvent.setup();
    mockRowProps.length = 0;
    await renderMobile(<QueueTutorial visible onDismiss={jest.fn()} />);
    expect(QUEUE_TUTORIAL_STEPS).toEqual([
      "present",
      "waiting",
      "getReady",
      "goToDoor",
      "enterNow",
    ]);
    const ladder = QUEUE_TUTORIAL_STEPS.filter((step) => step !== "present");
    for (const step of QUEUE_TUTORIAL_STEPS) {
      if (step !== "present") {
        const row = mockRowProps[mockRowProps.length - 1];
        expect(row?.step).toBe(step);
        expect(row?.item).toEqual({ ...sampleQueueEntry(step), readAt: expect.any(Number) });
      }
      if (step !== QUEUE_TUTORIAL_STEPS[QUEUE_TUTORIAL_STEPS.length - 1]) await next(user);
    }
    for (const step of ladder) expect(QUEUE_STEP_ORDER).toContain(step);
  });

  it("starts with the project's real Submit and Challenges tiles", async () => {
    await renderMobile(<QueueTutorial visible onDismiss={jest.fn()} />);
    expect(screen.getByText("Present to the judges")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Submit" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Challenges" })).toBeTruthy();
    expect(screen.getByText(/each challenge you choose/)).toBeTruthy();
  });

  it("numbers the waiting row's facts and explains each below it", async () => {
    const user = userEvent.setup();
    await renderMobile(<QueueTutorial visible onDismiss={jest.fn()} />);
    await next(user);
    expect(screen.getAllByText("Waiting")).toHaveLength(2);
    expect(screen.getByText(/No need to wait by the door/)).toBeTruthy();
    expect(screen.getByText("Position")).toBeTruthy();
    expect(screen.getByText(/^Wait ~20 min, around /)).toBeTruthy();
    expect(screen.getByText("Possible rooms: Room 2.4, Room 2.0")).toBeTruthy();
    for (const n of ["1", "2", "3"])
      expect(screen.getAllByText(n).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/About how long until you go to the door/)).toBeTruthy();
    expect(screen.getByText(/any of these rooms/)).toBeTruthy();
  });

  it("walks the ladder to the door and the turn, and finishes", async () => {
    const onDismiss = jest.fn();
    const user = userEvent.setup();
    await renderMobile(<QueueTutorial visible onDismiss={onDismiss} />);
    expect(screen.getByRole("button", { name: "Skip" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Back" })).toBeNull();

    await next(user);
    await next(user);
    expect(screen.getByText(/We’ll call you soon/)).toBeTruthy();
    expect(screen.getAllByText("Coming up soon")).toHaveLength(2);
    expect(screen.getByText("Possible rooms: Room 2.4, Room 2.0")).toBeTruthy();

    await next(user);
    expect(screen.getByText("Wait outside the room")).toBeTruthy();
    expect(screen.getByText("Go to the door")).toBeTruthy();
    expect(screen.getByText("Wait outside. Do not enter yet.")).toBeTruthy();
    expect(screen.getByText(/Keep your voice down, another team may be presenting/)).toBeTruthy();
    expect(screen.getByText(/you won’t be called to another challenge/)).toBeTruthy();

    await next(user);
    expect(screen.getByText("Enter now")).toBeTruthy();
    expect(screen.getByText(/or someone inside calls you/)).toBeTruthy();
    expect(screen.getByText("Room 2.4")).toBeTruthy();

    await user.press(screen.getByRole("button", { name: "Done" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("queue reveal (H38, H28)", () => {
  const reveal = (open: boolean) => ({
    open,
    origin: { x: 300, y: 50, width: 44, height: 44 },
    anchor: { current: null },
    show: jest.fn(),
    close: jest.fn(),
  });

  it("opens over the whole display like the wallet, with its title in the content and a close circle", async () => {
    const controller = reveal(true);
    await renderMobile(<QueueReveal reveal={controller} />);
    expect(screen.getByTestId("queue-reveal")).toBeTruthy();
    expect(screen.getByText("My queue")).toBeTruthy();
    await userEvent.setup().press(screen.getByTestId("queue-close"));
    expect(controller.close).toHaveBeenCalled();
  });

  it("puts help then close on the right, with the title on the same row at the left", async () => {
    await renderMobile(<QueueReveal reveal={reveal(true)} />);
    const flat = (id: string) =>
      StyleSheet.flatten(screen.getByTestId(id).props.style as StyleProp<ViewStyle>);
    const width = Dimensions.get("window").width;
    const closeLeft = flat("queue-close-frame").left as number;
    const help = flat("queue-accessory-frame");
    const helpLeft = width - (help.right as number) - 44;
    expect(closeLeft).toBeGreaterThan(helpLeft);
    expect(closeLeft - (helpLeft + 44)).toBeLessThanOrEqual(12);
    const { lead } = readingColumn(width);
    expect(closeLeft + 44).toBe(width - lead);
    const title = flat("queue-title-frame");
    expect(title.top).toBe(flat("queue-close-frame").top);
    expect(title.height).toBe(44);
    expect(title.left).toBe(lead);
    expect(screen.getByText("My queue")).toBeTruthy();
  });

  // #1896: the button that opens it stands halfway down the column, below the system's indicators.
  it.each([
    ["right", { left: 0, right: 84 }, 304],
    ["left", { left: 84, right: 0 }, 14],
  ])("keeps the title, help and close in one row above the queue beside a %s Duo column (H38, H55)", async (_edge, side, openerX) => {
    mockData = [entry(1, "waiting")];
    const opener = { x: openerX, y: 236, width: 44, height: 44 };
    await renderMobile(
      <SurfaceInsetsContext.Provider value={side}>
        <QueueReveal reveal={{ ...reveal(true), origin: opener }} />
      </SurfaceInsetsContext.Provider>,
      { insets: { top: 0, ...side } },
    );
    const flat = (id: string) =>
      StyleSheet.flatten(screen.getByTestId(id).props.style as StyleProp<ViewStyle>);
    const width = Dimensions.get("window").width;
    const title = flat("queue-title-frame");
    const help = flat("queue-accessory-frame");
    const close = flat("queue-close-frame");
    expect([title.top, help.top, close.top]).toEqual([20, 20, 20]);
    const { paddingHorizontal, maxWidth } = readingColumn(width).content;
    const room = width - side.left - side.right;
    const lead = paddingHorizontal + Math.max(0, (room - maxWidth) / 2);
    expect(title.left).toBe(side.left + lead);
    expect(close.left).toBe(width - side.right - lead - 44);
    const helpRight = width - (help.right as number);
    expect(helpRight).toBeLessThan(close.left as number);
    expect(width - (title.right as number)).toBeLessThanOrEqual(helpRight - 44);
    const list = StyleSheet.flatten(
      screen.getByTestId("queue-list").props.contentContainerStyle as StyleProp<ViewStyle>,
    );
    expect(list.paddingTop).toBeGreaterThanOrEqual((title.top as number) + 44);
  });

  it("renders nothing while closed", async () => {
    await renderMobile(<QueueReveal reveal={reveal(false)} />);
    expect(screen.queryByTestId("queue-reveal")).toBeNull();
  });
});
