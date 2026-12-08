import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Pressable as MockPressable, View as MockView } from "react-native";
import type { AdminScheduleItem } from "@/lib/schedule";

const mockSaveTranslations = jest.fn();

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
jest.mock("@/components/pressable-feedback", () => ({ PressableFeedback: () => null }));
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
  saveScheduleTranslations: (...args: unknown[]) => mockSaveTranslations(...args),
}));

import { ScheduleFormModal } from "@/components/schedule-form-modal";
import { renderMobile } from "./render";

const saved = { id: 7, title: "Opening" } as unknown as AdminScheduleItem;

describe("schedule form: writing language", () => {
  it("keeps the title typed under another language as that translation, not the item's title", async () => {
    mockSaveTranslations.mockResolvedValue(saved);
    const onSubmit = jest.fn().mockResolvedValue(saved);
    await renderMobile(
      <ScheduleFormModal
        visible
        onClose={jest.fn()}
        initial={
          {
            title: "Opening",
            description: null,
            location: null,
            type: "talk",
            requiresScan: false,
            startsAt: "2026-08-29T20:00:00.000Z",
            endsAt: "2026-08-29T21:00:00.000Z",
            visibility: "shown",
            publishAt: null,
            audiences: [],
            liveActivityAudience: false,
            contactNote: null,
            notes: null,
          } as never
        }
        onSubmit={onSubmit}
        onSaved={jest.fn()}
      />,
    );
    expect(screen.getByDisplayValue("Opening")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("pick-gl"));
    expect(screen.queryByDisplayValue("Opening")).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Title"), "Apertura");
    await fireEvent.press(screen.getByLabelText("save-form"));

    await waitFor(() => expect(mockSaveTranslations).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0].title).toBe("Opening");
    expect(mockSaveTranslations.mock.calls[0][1]).toEqual({ gl: { title: "Apertura" } });
  });
});
