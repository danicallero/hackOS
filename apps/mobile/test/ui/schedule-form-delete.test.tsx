import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Pressable as MockPressable, View as MockView } from "react-native";

const mockDelete = jest.fn();

jest.mock("@/lib/auth-client", () => ({ authClient: {} }));
jest.mock("@/lib/api", () => ({ ApiError: class ApiError extends Error {}, apiFetch: jest.fn() }));
jest.mock("@/lib/alert", () => ({ alert: jest.fn() }));
jest.mock("@/components/app-menu", () => ({
  MenuView: ({
    actions,
    onPressAction,
    children,
  }: {
    actions: { id: string }[];
    onPressAction: (event: { nativeEvent: { event: string } }) => void;
    children: ReactNode;
  }) =>
    actions.some((action) => action.id === "gl") ? (
      <MockView>
        <MockPressable
          accessibilityLabel="pick-gl"
          onPress={() => onPressAction({ nativeEvent: { event: "gl" } })}
        />
        {children}
      </MockView>
    ) : null,
}));
jest.mock("@/components/date-time-field", () => ({
  DateTimeField: () => null,
  DateTimeValueRow: () => null,
}));
jest.mock("@/components/glass-view", () => ({
  GlassView: ({ children }: { children: ReactNode }) => <MockView>{children}</MockView>,
}));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/components/pressable-feedback", () => ({
  PressableFeedback: ({ children, onPress }: { children: ReactNode; onPress: () => void }) => (
    <MockPressable accessibilityRole="button" onPress={onPress}>
      {children}
    </MockPressable>
  ),
}));
jest.mock("@/components/native-ui", () => ({
  AppSwitch: () => null,
  FloatingGlassButton: () => null,
  Section: ({ children }: { children: ReactNode }) => <MockView>{children}</MockView>,
  Separator: () => null,
}));
jest.mock("@/components/form-modal-sections", () => ({
  FormModalShell: ({ children, onSave }: { children: ReactNode; onSave: () => void }) => (
    <MockView>
      <MockPressable accessibilityLabel="save-form" onPress={onSave} />
      {children}
    </MockView>
  ),
}));
jest.mock("@/components/schedule-links-fields", () => ({
  CompaniesField: () => null,
  SpeakersField: () => null,
  chosenCompanies: () => [],
  useCompanies: () => ({ options: [], available: false }),
}));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    language: "en",
    t: (key: string) => ({ scheduleTitleLabel: "Title" })[key] ?? key,
  }),
}));
jest.mock("@/lib/schedule", () => ({
  ...jest.requireActual("@/lib/schedule"),
  fetchScheduleTranslateAvailability: jest.fn().mockResolvedValue(false),
  deleteScheduleItem: (...args: unknown[]) => mockDelete(...args),
  fetchScheduleRsvp: jest.fn().mockResolvedValue(null),
}));

import { ScheduleFormModal } from "@/components/schedule-form-modal";
import { alert } from "@/lib/alert";
import { renderMobile } from "./render";

describe("schedule form: delete (H59)", () => {
  it("deletes the entry only after the confirmation", async () => {
    mockDelete.mockResolvedValue(undefined);
    const onDeleted = jest.fn();
    await renderMobile(
      <ScheduleFormModal
        visible
        scheduleId={7}
        onClose={jest.fn()}
        onDeleted={onDeleted}
        onSubmit={jest.fn()}
      />,
    );
    await fireEvent.press(screen.getByText("scheduleDelete"));
    expect(mockDelete).not.toHaveBeenCalled();

    const buttons = jest.mocked(alert).mock.calls[0]?.[2];
    buttons?.find((button) => button.style === "destructive")?.onPress?.();
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(7));
    expect(mockDelete).toHaveBeenCalledWith(7);
  });
});
