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
  useNavigation: () => ({ getState: () => ({ index: 1 }), setOptions: jest.fn() }),
  useRouter: () => ({ back: jest.fn(), push: mockPush }),
  useScrollToTop: () => {},
}));
jest.mock("expo-router/stack", () => require("./toolbar-mock").stackWithToolbar());
jest.mock("@/components/header-back-button", () => ({ EntryBackToolbar: () => null }));
const mockDrawn: { step: string; item: unknown }[] = [];
jest.mock("@/components/queue-row", () => {
  const actual = jest.requireActual("@/components/queue-row");
  const { createElement } = jest.requireActual("react");
  return {
    ...actual,
    QueueRow: (props: { step: string; item: unknown }) => {
      mockDrawn.push(props);
      return createElement(actual.QueueRow, props);
    },
  };
});
jest.mock("@/components/queue-now", () => {
  const actual = jest.requireActual("@/components/queue-now");
  const { createElement } = jest.requireActual("react");
  return {
    QueueNow: (props: { step: string; entry: unknown }) => {
      mockDrawn.push({ step: props.step, item: props.entry });
      return createElement(actual.QueueNow, props);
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
jest.mock("@/lib/router-tabs-inset", () => ({
  useRouterTabBarBottomInset: () => 0,
  useRouterTabBarScrollBottomInset: () => 0,
}));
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
import QueueScreen, { MyQueuePage, QueueReveal } from "@/components/my-queue-screen";
import { QUEUE_TUTORIAL_STEPS, QueueTutorial, sampleQueueEntry } from "@/components/queue-tutorial";
import type { RevealController } from "@/components/reveal-overlay";
import { resetStatusNoticeAttempts } from "@/components/status-notice";
import { useMyQueue } from "@/lib/use-my-queue";
import { SurfaceInsetsContext } from "@/lib/vertical-bar-edge";
import { readingColumn } from "@/theme/layout-participant";
import { renderMobile } from "./render";

const Queue = ({ helpRequest }: { helpRequest?: number }) => (
  <QueueScreen queue={useMyQueue()} contentTopInset={0} helpRequest={helpRequest} />
);
const Reveal = ({ reveal }: { reveal: RevealController }) => (
  <QueueReveal queue={useMyQueue()} reveal={reveal} />
);
const Page = () => <MyQueuePage queue={useMyQueue()} />;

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
    const view = await renderMobile(<Queue />);
    expect(screen.queryByText("Present to the judges")).toBeNull();
    await view.unmount();
    await renderMobile(<Queue helpRequest={1} />);
    expect(screen.getByText("Present to the judges")).toBeTruthy();
  });

  it("says when the team is called, then its place and the wait on the queue's own row", async () => {
    mockData = [entry(3, "waiting")];
    await renderMobile(<Queue />);
    expect(screen.getByText(/^We’ll call you around \d\d?:\d[05]( [AP]M)?$/)).toBeTruthy();
    expect(screen.getByText("No need to wait by the door.")).toBeTruthy();
    expect(screen.getByText("3rd")).toBeTruthy();
    expect(screen.getByText("Challenge 3")).toBeTruthy();
    expect(screen.getByText("~30 min")).toBeTruthy();
    expect(screen.queryByText(/^(Waiting|Position)$/)).toBeNull();
  });

  it("speaks of the queue that calls first, whatever its place", async () => {
    mockData = [entry(1, "waiting", { etaMinutes: 60 }), entry(2, "waiting", { etaMinutes: 2 })];
    await renderMobile(<Queue />);
    expect(
      screen.getByLabelText(/^We’ll call you very soon.*Challenge 2, Project 2$/),
    ).toBeTruthy();
  });

  it("does not promise a time without an estimate", async () => {
    mockData = [entry(1, "waiting", { etaMinutes: null })];
    await renderMobile(<Queue />);
    expect(screen.getByText("We’ll call you when it’s your turn")).toBeTruthy();
    expect(screen.queryByText(/~/)).toBeNull();
  });

  it("names the project only for a person with several", async () => {
    mockData = [entry(1, "waiting"), entry(2, "waiting", { repoId: 101, repoName: "Project 1" })];
    const view = await renderMobile(<Queue />);
    expect(screen.queryByText("Project 1")).toBeNull();
    await view.unmount();
    mockData = [entry(1, "waiting"), entry(2, "waiting")];
    await renderMobile(<Queue />);
    expect(screen.getByText("Project 1")).toBeTruthy();
    expect(screen.getByText("Project 2")).toBeTruthy();
  });

  it("says once when the places will be shown, with the challenges but no number or room", async () => {
    const hidden = { hidden: { startsAt: "2027-01-10T09:00:00.000Z" } };
    const nothing = { position: null, etaMinutes: null, rooms: [], ...hidden };
    mockData = [entry(1, "waiting", nothing), entry(2, "waiting", nothing)];
    await renderMobile(<Queue />);
    expect(screen.getAllByText(/^You'll see your turn on Sunday 10 at \d/)).toHaveLength(1);
    expect(screen.getByText("Challenge 1")).toBeTruthy();
    expect(screen.getByText("Challenge 2")).toBeTruthy();
    expect(screen.queryByTestId("queue-position")).toBeNull();
    expect(screen.queryByText(/~|2\.4|call you/)).toBeNull();
  });

  it("puts the call first and takes it out of the list, with judged teams last", async () => {
    mockData = [
      entry(1, "waiting"),
      entry(2, "completed"),
      entry(3, "called", { room: room(9, "Room 2.4") }),
      entry(4, "waiting"),
    ];
    await renderMobile(<Queue />);
    expect(screen.getByText("Go to Room 2.4")).toBeTruthy();
    expect(screen.getByText("Floor 2")).toBeTruthy();
    expect(screen.getByText("Wait outside. Do not enter yet.")).toBeTruthy();
    expect(screen.getByText("Challenge 3, Project 3")).toBeTruthy();
    const names = screen.getAllByText(/^Challenge \d$/).map((node) => node.props.children);
    expect(names).toEqual(["Challenge 1", "Challenge 4", "Challenge 2"]);
  });

  it("still says to enter, or to get ready, when it opens after the notice (H31)", async () => {
    mockData = [entry(3, "called", { room: room(9, "Room 2.4"), letIn: true })];
    const view = await renderMobile(<Queue />);
    expect(screen.getByText("Go into Room 2.4 now")).toBeTruthy();
    await view.unmount();
    mockData = [entry(3, "waiting", { precalled: true })];
    await renderMobile(<Queue />);
    expect(screen.queryByText("No need to wait by the door.")).toBeNull();
  });

  it("keeps a second call in the list, with the room it is in", async () => {
    mockData = [1, 2].map((id) => entry(id, "called", { room: room(id, `Room ${id}`) }));
    await renderMobile(<Queue />);
    expect(screen.getByText("Go to Room 1")).toBeTruthy();
    expect(screen.getByLabelText(/^Challenge 2, .*Room 2$/)).toBeTruthy();
  });

  it("tells a called team whose room is unknown to go to the door", async () => {
    mockData = [entry(1, "called")];
    await renderMobile(<Queue />);
    expect(screen.getByText("Go to the door")).toBeTruthy();
  });

  it("names a single possible room as where the team will present", async () => {
    mockData = [entry(1, "waiting")];
    await renderMobile(<Queue />);
    expect(screen.getByText("You present in 2.4")).toBeTruthy();
  });

  it("lists every possible room on each waiting row", async () => {
    const rooms = [room(1, "2.0"), room(2, "2.1"), room(3, "2.4")];
    mockData = [
      entry(1, "waiting", { rooms, challengeTitle: "Shared" }),
      entry(2, "waiting", { rooms, challengeTitle: "Shared" }),
    ];
    await renderMobile(<Queue />);
    expect(screen.getAllByText("Possible rooms: 2.0, 2.1, 2.4")).toHaveLength(2);
  });

  it("pins the size of the place by its digits, with no shrink-to-fit (R55)", async () => {
    mockData = [1, 2, 10, 100, 1000].map((position, index) =>
      entry(index + 1, "waiting", { position }),
    );
    await renderMobile(<Queue />);
    const figures = screen.getAllByTestId("queue-position");
    for (const node of figures) {
      expect(node.props.adjustsFontSizeToFit).toBeUndefined();
      expect(node.props.minimumFontScale).toBeUndefined();
      expect(node.props.numberOfLines).toBe(1);
    }
    const sizes = figures.map(
      (node) =>
        (StyleSheet.flatten(node.props.style as StyleProp<TextStyle>) as TextStyle).fontSize,
    );
    expect(sizes).toEqual([22, 22, 22, 17, 17]);
  });

  it("is headed by the drawing of the most urgent turn only (H55)", async () => {
    mockData = [entry(1, "waiting"), entry(2, "called"), entry(3, "completed")];
    await renderMobile(<Queue />);
    const drawings = screen.getAllByTestId(/^empty-art-/, { includeHiddenElements: true });
    expect(drawings.map((drawing) => drawing.props.testID)).toEqual(["empty-art-queueGoToDoor"]);
  });

  it("tells a team being presented where it is", async () => {
    mockData = [entry(1, "presenting", { room: room(1, "2.4") })];
    await renderMobile(<Queue />);
    expect(screen.getByText("You’re presenting")).toBeTruthy();
    expect(screen.getByText("2.4, Floor 2")).toBeTruthy();
    expect(screen.queryByTestId("queue-position")).toBeNull();
  });

  it("explains an empty queue", async () => {
    await renderMobile(<Queue />);
    expect(screen.getByText("Not in a queue")).toBeTruthy();
  });

  it("holds the place of the cards while loading", async () => {
    mockData = null;
    mockLoading = true;
    await renderMobile(<Queue />);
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
    await renderMobile(<Queue />);
    expect(mockAsk).toHaveBeenCalledWith({ prompt: false });
    expect(screen.queryByText(OFF)).toBeNull();
  });

  it.each([
    "called",
    "presenting",
    "completed",
  ])("says nothing when no team is waiting (%s)", async (status) => {
    mockData = [entry(1, status, { room: room(9, "Room 2.4") })];
    await renderMobile(<Queue />);
    expect(screen.queryByText(OFF)).toBeNull();
    expect(mockAsk).not.toHaveBeenCalled();
  });

  it("opens the settings when refused, and goes away on coming back with them on", async () => {
    const open = jest.spyOn(Linking, "openSettings").mockResolvedValue();
    await renderMobile(<Queue />);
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
    await renderMobile(<Queue />);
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
    await renderMobile(<Queue />);
    const button = await screen.findByRole("button", { name: "Turn on" });
    mockPermission = { status: "denied", canAskAgain: false };
    await userEvent.setup().press(button);
    expect(await screen.findByRole("button", { name: "Open Settings" })).toBeTruthy();
  });
});

describe("queue tutorial (H38)", () => {
  const next = (user: ReturnType<typeof userEvent.setup>) =>
    user.press(screen.getByRole("button", { name: "Next" }));

  it("draws the screen's own parts for each ladder state it teaches", async () => {
    const user = userEvent.setup();
    mockDrawn.length = 0;
    await renderMobile(<QueueTutorial visible onDismiss={jest.fn()} />);
    const ladder = QUEUE_TUTORIAL_STEPS.filter((step) => step !== "present");
    for (const step of ladder) {
      await next(user);
      const drawn = mockDrawn[mockDrawn.length - 1];
      expect(drawn?.step).toBe(step);
      expect(drawn?.item).toEqual({
        ...sampleQueueEntry(step, "Floor 2"),
        readAt: expect.any(Number),
      });
      expect(QUEUE_STEP_ORDER).toContain(step);
    }
    expect(ladder).toEqual(["waiting", "getReady", "goToDoor", "enterNow"]);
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
    expect(screen.getByText("Waiting")).toBeTruthy();
    expect(screen.getByText(/No need to wait by the door/)).toBeTruthy();
    expect(screen.getByText("6th")).toBeTruthy();
    expect(screen.getByText("~20 min")).toBeTruthy();
    expect(screen.getByText("Possible rooms: A2.1, A2.2")).toBeTruthy();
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
    expect(screen.getByText("Coming up soon")).toBeTruthy();
    expect(screen.getByText("Possible rooms: A2.1, A2.2")).toBeTruthy();

    await next(user);
    expect(screen.getByText("Wait outside the room")).toBeTruthy();
    expect(screen.getByText("Go to A2.1")).toBeTruthy();
    expect(screen.getByText("Wait outside. Do not enter yet.")).toBeTruthy();
    expect(screen.getByText(/Keep your voice down, another team may be presenting/)).toBeTruthy();
    expect(screen.getByText(/you won’t be called to another challenge/)).toBeTruthy();

    await next(user);
    expect(screen.getByText("Go into A2.1 now")).toBeTruthy();
    expect(screen.getByText(/or someone inside calls you/)).toBeTruthy();

    await user.press(screen.getByRole("button", { name: "Done" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("My queue as the first page of its tab (H38)", () => {
  it("has the queues, the help and the way to My projects", async () => {
    mockData = [entry(1, "waiting")];
    const user = userEvent.setup();
    await renderMobile(<Page />);
    expect(screen.getByRole("header", { name: "My queue" })).toBeTruthy();
    expect(screen.getByText("Challenge 1")).toBeTruthy();
    expect(screen.queryByTestId("queue-close")).toBeNull();
    await user.press(screen.getByRole("button", { name: "My Projects" }));
    expect(mockPush).toHaveBeenCalledWith("/queue/projects");
    await user.press(screen.getByRole("button", { name: "How the queue works" }));
    expect(screen.getByRole("button", { name: "Next" })).toBeTruthy();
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
    await renderMobile(<Reveal reveal={controller} />);
    expect(screen.getByTestId("queue-reveal")).toBeTruthy();
    expect(screen.getByText("My queue")).toBeTruthy();
    await userEvent.setup().press(screen.getByTestId("queue-close"));
    expect(controller.close).toHaveBeenCalled();
  });

  it("puts help then close on the right, with the title on the same row at the left", async () => {
    await renderMobile(<Reveal reveal={reveal(true)} />);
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
        <Reveal reveal={{ ...reveal(true), origin: opener }} />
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
    await renderMobile(<Reveal reveal={reveal(false)} />);
    expect(screen.queryByTestId("queue-reveal")).toBeNull();
  });
});
