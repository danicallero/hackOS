import type { JudgingWishState } from "@hackos/shared/judging-wish";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";

const mockMutation = jest.fn();
const mockFailure = jest.fn();
jest.mock("@/lib/api-mutation", () => ({
  apiMutation: (...args: unknown[]) => mockMutation(...args),
}));
jest.mock("@/lib/show-failure", () => ({
  showFailure: (...args: unknown[]) => mockFailure(...args),
}));
jest.mock("@/lib/auth-client", () => ({ authClient: {} }));
const mockFetch = jest.fn();
jest.mock("@/lib/api", () => ({
  ...jest.requireActual("@/lib/api"),
  apiFetch: (...args: unknown[]) => mockFetch(...args),
}));
jest.mock("@/theme/colors", () => ({ colors: new Proxy({}, { get: () => "#171717" }) }));
jest.mock("@/components/app-menu", () => {
  const React = jest.requireActual("react");
  const { Pressable, Text } = jest.requireActual("react-native");
  return {
    MenuView: ({
      actions,
      onPressAction,
      children,
    }: {
      actions: { id: string; title: string }[];
      onPressAction: (event: { nativeEvent: { event: string } }) => void;
      children: unknown;
    }) =>
      React.createElement(
        React.Fragment,
        null,
        children,
        ...actions.map((action) =>
          React.createElement(
            Pressable,
            {
              key: action.id,
              onPress: () => onPressAction({ nativeEvent: { event: action.id } }),
            },
            React.createElement(Text, null, action.title),
          ),
        ),
      ),
  };
});

import { ProjectJudgingWish } from "@/components/project-judging-wish";
import { setEventTimeZone } from "@/lib/event-time";
import type { NativeProject } from "@/lib/projects";
import { renderMobile } from "./render";

const project = {
  id: 5,
  presentationTimingPreference: "no_preference",
  judgingWish: {
    canEdit: true,
    drawn: false,
    opensAt: null,
    several: false,
    times: {
      early: { from: "2100-05-10T08:00:00Z", until: "2100-05-10T09:30:00Z" },
      middle: { from: "2100-05-10T09:30:00Z", until: "2100-05-10T11:00:00Z" },
      late: { from: "2100-05-10T11:00:00Z", until: "2100-05-10T12:30:00Z" },
    },
  },
} as unknown as NativeProject;

const waiting: JudgingWishState = {
  canEdit: false,
  drawn: false,
  opensAt: "2100-05-09T16:00:00Z",
  several: false,
  times: null,
};
const withWish = (judgingWish: JudgingWishState): NativeProject => ({ ...project, judgingWish });

beforeEach(() => {
  jest.clearAllMocks();
  setEventTimeZone("Europe/Madrid");
});

describe("when a team would like to present (H20)", () => {
  it("offers the times in the event's zone and saves the choice", async () => {
    mockMutation.mockResolvedValue({});
    await renderMobile(<ProjectJudgingWish project={project} />);
    await fireEvent.press(screen.getByText(/10:00.*11:30/));
    await waitFor(() =>
      expect(mockMutation).toHaveBeenCalledWith(
        "/api/me/projects/5",
        { presentationTimingPreference: "early" },
        "PATCH",
      ),
    );
    expect(screen.getAllByText(/10:00.*11:30/)).toHaveLength(2);
  });

  it("keeps the last saved time when saving fails, and says why", async () => {
    mockMutation.mockRejectedValue(new Error("offline"));
    await renderMobile(<ProjectJudgingWish project={project} />);
    await fireEvent.press(screen.getByText(/10:00.*11:30/));
    await waitFor(() => expect(mockFailure).toHaveBeenCalled());
    expect(screen.getAllByText(/10:00.*11:30/)).toHaveLength(1);
  });

  it("only shows it after the draw", async () => {
    await renderMobile(
      <ProjectJudgingWish
        project={{
          ...project,
          presentationTimingPreference: "late",
          judgingWish: { ...waiting, opensAt: null, drawn: true },
        }}
      />,
    );
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByText("Your preference")).toBeTruthy();
    expect(screen.getByText("At the end")).toBeTruthy();
    expect(screen.queryByText(/drawn/)).toBeNull();
  });

  it("shows nothing after the draw to a team that asked for no hour", async () => {
    await renderMobile(
      <ProjectJudgingWish project={withWish({ ...waiting, opensAt: null, drawn: true })} />,
    );
    expect(screen.queryByText("Your preference")).toBeNull();
  });

  it("says from when the team can choose, in the event's zone", async () => {
    await renderMobile(<ProjectJudgingWish project={withWish(waiting)} />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByText(/You can choose from Sunday 9 at (18:00|06:00 PM)/)).toBeTruthy();
  });

  it("says that the hours are for the first presentation only in several challenges", async () => {
    const wish = project.judgingWish as JudgingWishState;
    const { unmount } = await renderMobile(<ProjectJudgingWish project={project} />);
    expect(screen.queryByText(/only for the first one/)).toBeNull();
    await unmount();
    await renderMobile(<ProjectJudgingWish project={withWish({ ...wish, several: true })} />);
    expect(screen.getByText(/only for the first one/)).toBeTruthy();
    expect(screen.queryByText("The order is decided in a draw.")).toBeNull();
  });

  it("offers the choice without hours, and says that a draw decides", async () => {
    await renderMobile(
      <ProjectJudgingWish
        project={withWish({ ...waiting, canEdit: true, opensAt: null, several: true })}
      />,
    );
    expect(screen.getByText("When would you rather present?")).toBeTruthy();
    expect(screen.getByText("The order is decided in a draw.")).toBeTruthy();
    expect(screen.queryByText(/\d:\d\d|only for the first one/)).toBeNull();
  });
});
