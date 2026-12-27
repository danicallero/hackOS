import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Pressable as MockPressable, Text as MockText, View as MockView } from "react-native";

const mockBack = jest.fn();
const mockHelpMutation = jest.fn();
const mockSetData = jest.fn();
const mockProfile = {
  published: true,
  topics: [{ id: 4, name: "Docker" }],
  challengeIds: [2],
  challengeOptions: [
    { id: 1, name: "Best Beginner Hack" },
    { id: 2, name: "Best Use of AI" },
  ],
};

jest.mock("expo-router", () => ({ useRouter: () => ({ back: mockBack }) }));
jest.mock("@/lib/api", () => ({ ApiError: class extends Error {} }));
jest.mock("@/lib/haptics", () => require("./haptics-mock").hapticsMock());
jest.mock("@/lib/api-mutation", () => ({
  apiMutation: (...args: unknown[]) => mockHelpMutation(...args),
}));
jest.mock("@/lib/use-help-resource", () => ({
  useHelpResource: () => ({
    data: mockProfile,
    error: null,
    loading: false,
    load: jest.fn(),
    setData: mockSetData,
  }),
}));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));
jest.mock("@/components/native-ui", () => ({
  EmptyState: ({ title }: { title: string }) => <MockText>{title}</MockText>,
  Section: ({ children }: { children: ReactNode }) => <MockView>{children}</MockView>,
  Separator: () => null,
}));
jest.mock("@/components/no-results-state", () => ({ NoResultsState: () => null }));
jest.mock("@/components/RequestFeedback", () => ({
  RequestFeedback: ({ error }: { error?: Error | null }) =>
    error ? <MockText>{error.message}</MockText> : null,
}));
jest.mock("@/components/person-avatar", () => ({ PersonAvatar: () => null }));
jest.mock("@/components/project-ui", () => ({ NavRow: () => null }));
jest.mock("@/components/skeleton", () => ({ SkeletonBar: () => null, SkeletonGroup: () => null }));
jest.mock("@/theme/colors", () => ({
  colors: new Proxy({}, { get: (_target, key) => (key === "__esModule" ? false : "black") }),
}));
jest.mock("@/components/searchable-picker", () => ({
  NO_EXTENT: { lead: 0, results: 0 },
  SearchLead: require("react").createContext(() => {}),
  SearchablePickerSheet: ({
    children,
    onConfirm,
  }: {
    children: ReactNode;
    onConfirm: () => void;
  }) => (
    <MockView>
      <MockPressable accessibilityLabel="confirm" onPress={onConfirm} />
      {children}
    </MockView>
  ),
}));

import { HelperChallengePickerScreen } from "@/components/help-desk/helper-challenge-picker-screen";
import { currentError } from "@/lib/error-toast";
import { renderMobile } from "./render";

const selected = (label: string) => screen.getByLabelText(label).props.accessibilityState.selected;

describe("helper challenge alerts picker (H61)", () => {
  beforeEach(() => {
    mockBack.mockReset();
    mockHelpMutation.mockReset();
    mockSetData.mockReset();
  });

  it("shows the saved choice and closes without a request when nothing changed", async () => {
    await renderMobile(<HelperChallengePickerScreen />);
    expect(selected("Best Use of AI")).toBe(true);
    expect(selected("helpDeskAlertAll")).toBe(false);

    await fireEvent.press(screen.getByLabelText("confirm"));
    expect(mockHelpMutation).not.toHaveBeenCalled();
    expect(mockBack).toHaveBeenCalledTimes(1);
  });

  it("saves the edited draft with the rest of the profile, then closes", async () => {
    const saved = { ...mockProfile, challengeIds: [2, 1] };
    mockHelpMutation.mockResolvedValueOnce(saved);
    await renderMobile(<HelperChallengePickerScreen />);
    await fireEvent.press(screen.getByLabelText("Best Beginner Hack"));
    await waitFor(() => expect(selected("Best Beginner Hack")).toBe(true));
    await fireEvent.press(screen.getByLabelText("confirm"));

    await waitFor(() => expect(mockBack).toHaveBeenCalledTimes(1));
    expect(mockHelpMutation).toHaveBeenCalledWith(
      "/api/me/helper-profile",
      { published: true, topicIds: [4], challengeIds: [2, 1] },
      "PUT",
    );
    expect(mockSetData).toHaveBeenCalledWith(saved);
  });

  it("clears every challenge with All requests and stays open when the save fails", async () => {
    mockHelpMutation.mockRejectedValueOnce(new Error("save failed"));
    await renderMobile(<HelperChallengePickerScreen />);
    await fireEvent.press(screen.getByLabelText("helpDeskAlertAll"));
    expect(selected("helpDeskAlertAll")).toBe(true);
    expect(selected("Best Use of AI")).toBe(false);

    await fireEvent.press(screen.getByLabelText("confirm"));
    await waitFor(() => expect(currentError()?.message).toBe("changesNotSaved"));
    expect(mockHelpMutation.mock.calls[0][1]).toMatchObject({ challengeIds: [] });
    expect(mockBack).not.toHaveBeenCalled();
  });

  it("retries with the choice made after the failure (#2120)", async () => {
    mockHelpMutation.mockRejectedValueOnce(new Error("save failed"));
    await renderMobile(<HelperChallengePickerScreen />);
    await fireEvent.press(screen.getByLabelText("helpDeskAlertAll"));
    await fireEvent.press(screen.getByLabelText("confirm"));
    await waitFor(() => expect(currentError()?.onRetry).toBeDefined());
    await fireEvent.press(screen.getByLabelText("Best Beginner Hack"));

    mockHelpMutation.mockResolvedValueOnce(mockProfile);
    await act(async () => currentError()?.onRetry?.());
    expect(mockHelpMutation.mock.calls[1][1]).toMatchObject({ challengeIds: [1] });
  });
});
