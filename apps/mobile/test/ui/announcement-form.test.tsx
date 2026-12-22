import { fireEvent, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Pressable as MockPressable, Text as MockText, View as MockView } from "react-native";

jest.mock("@/components/app-menu", () => ({ MenuView: () => null }));
jest.mock("@/components/date-time-field", () => ({ DateTimeField: () => null }));
jest.mock("@/components/entity-picker", () => ({ EntityPicker: () => null, personEntity: {} }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/components/RequestFeedback", () => ({ RequestFeedback: () => null }));
jest.mock("@/components/native-ui", () => ({
  Section: ({ children }: { children: ReactNode }) => <MockView>{children}</MockView>,
  ToggleRow: ({
    label,
    value,
    onChange,
  }: {
    label: string;
    value: boolean;
    onChange: (next: boolean) => void;
  }) => (
    <MockPressable onPress={() => onChange(!value)}>
      <MockText>{label}</MockText>
    </MockPressable>
  ),
}));
jest.mock("@/components/form-modal-sections", () => ({
  FormModalShell: ({ children, saveDisabled }: { children: ReactNode; saveDisabled?: boolean }) => (
    <MockView>
      <MockText>{saveDisabled ? "save-off" : "save-on"}</MockText>
      {children}
    </MockView>
  ),
  FormModalTranslationsDisclosure: () => null,
}));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({ language: "es", t: (key: string) => key }),
}));
jest.mock("@/lib/announcements-admin", () => ({
  ANNOUNCEMENT_CHANNELS: ["in_app"],
  ANNOUNCEMENT_SCREEN_PLACEMENTS: ["none"],
  fetchAnnouncementTargetingOptions: jest.fn().mockResolvedValue({ roles: [] }),
  fetchFoodIntolerances: jest.fn().mockResolvedValue([]),
}));
jest.mock("@/components/translation-review-sheet", () => ({ TranslationReviewSheet: () => null }));
jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));
jest.mock("@/lib/translations", () => ({
  ...jest.requireActual("@/lib/translations"),
  fetchTranslationAvailability: jest.fn().mockResolvedValue(false),
}));

import { AnnouncementFormModal } from "@/components/announcement-form-modal";
import { renderMobile } from "./render";

it("states the recipients and blocks saving without any destination (H50)", async () => {
  await renderMobile(<AnnouncementFormModal visible onClose={jest.fn()} onSubmit={jest.fn()} />);
  expect(screen.getByText("announcementDestinations")).toBeTruthy();
  expect(screen.getByText("save-on")).toBeTruthy();

  await fireEvent.press(screen.getByText("announcementNotifyLabel"));

  expect(screen.getByText("announcementNeedsDestination")).toBeTruthy();
  expect(screen.getByText("save-off")).toBeTruthy();
});
