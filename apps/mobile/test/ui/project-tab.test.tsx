import { act, screen } from "@testing-library/react-native";
import { useReducer } from "react";
import { AppState } from "react-native";

let mockFocus: () => void = () => {};
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual("react");
  return {
    useFocusEffect: (effect: () => () => void) => {
      mockFocus = effect;
      useEffect(() => effect(), [effect]);
    },
  };
});
let mockCreating: (creating: boolean) => void = () => {};
jest.mock("@/components/my-projects-screen", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    MyProjects: ({ onCreating }: { onCreating: (creating: boolean) => void }) => {
      mockCreating = onCreating;
      return <Text>My projects</Text>;
    },
  };
});
jest.mock("@/components/my-queue-screen", () => {
  const { Text } = jest.requireActual("react-native");
  return { MyQueuePage: () => <Text>My queue</Text> };
});
jest.mock("@/lib/me-context", () => ({ useMeContext: () => ({ me: mockMe }) }));
const mockRead = { data: null as unknown, loading: false, load: jest.fn(async () => undefined) };
const mockDates = { data: null as unknown, loading: false, load: jest.fn(async () => undefined) };
jest.mock("@/theme", () => ({ colors: { background: "#ffffff" } }));
jest.mock("@/lib/use-my-queue", () => ({ useMyQueue: () => ({ ...mockRead }) }));
jest.mock("@/lib/use-event-dates", () => ({ useEventDates: () => ({ ...mockDates }) }));

import { ProjectTab } from "@/components/project-tab";
import { renderMobile } from "./render";

let update: () => void = () => {};
function Tab() {
  update = useReducer((count: number) => count + 1, 0)[1];
  return <ProjectTab />;
}
let mockMe = { hasQueueItems: true, edition: { isCurrent: true } };
const waiting = [{ status: "waiting", hidden: null }];
const judged = [{ status: "completed", hidden: null }];
let foreground: (state: string) => void = () => {};

beforeEach(() => {
  mockMe = { hasQueueItems: true, edition: { isCurrent: true } };
  Object.assign(mockRead, { data: waiting, loading: false });
  Object.assign(mockDates, { data: null, loading: false });
  jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
    foreground = listener as never;
    return { remove: jest.fn() } as never;
  });
});

const shows = (title: string) => {
  const other = title === "My queue" ? "My projects" : "My queue";
  expect(screen.getByText(title)).toBeTruthy();
  expect(screen.queryByText(other)).toBeNull();
};

describe("the Project tab (H19, H38)", () => {
  it("opens with My queue during the judging and with My projects after it", async () => {
    await renderMobile(<Tab />);
    shows("My queue");
    mockDates.data = { judgingEndsAt: "2020-01-01T00:00:00Z" };
    await act(async () => mockFocus());
    shows("My projects");
  });

  it("does not change under the reader, only the next time it opens", async () => {
    await renderMobile(<Tab />);
    mockRead.data = judged;
    await act(async () => update());
    shows("My queue");
    await act(async () => foreground("active"));
    shows("My projects");
  });

  it("never closes a project being created", async () => {
    mockRead.data = judged;
    await renderMobile(<Tab />);
    await act(async () => mockCreating(true));
    mockRead.data = waiting;
    await act(async () => foreground("active"));
    shows("My projects");
  });

  it("shows neither page until the first answer to a person with queues", async () => {
    Object.assign(mockRead, { data: null, loading: true });
    await renderMobile(<Tab />);
    expect(screen.queryByText(/^My /)).toBeNull();
    mockMe = { ...mockMe, hasQueueItems: false };
    await act(async () => update());
    shows("My projects");
  });

  it("opens with My projects in a past edition", async () => {
    mockMe = { hasQueueItems: true, edition: { isCurrent: false } };
    await renderMobile(<Tab />);
    shows("My projects");
  });
});
