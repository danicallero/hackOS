import { fireEvent, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Pressable as MockPressable, Text as MockText, View as MockView } from "react-native";

jest.mock("@/components/app-menu", () => ({ MenuView: () => null }));
jest.mock("@/components/date-time-field", () => ({ DateTimeField: () => null }));
jest.mock("@/components/entity-picker", () => ({ EntityPicker: () => null, personEntity: {} }));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/components/RequestFeedback", () => ({ RequestFeedback: () => null }));
jest.mock("@/components/pick-row", () => ({ PickRow: () => null }));
jest.mock("@/components/native-ui", () => ({
  FieldRow: jest.requireActual("@/components/native-ui").FieldRow,
  FieldInput: jest.requireActual("@/components/native-ui").FieldInput,
  Separator: jest.requireActual("@/components/native-ui").Separator,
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
  FormModalShell: ({
    children,
    saveDisabled,
    onSave,
  }: {
    children: ReactNode;
    saveDisabled?: boolean;
    onSave: () => void;
  }) => (
    <MockView>
      <MockPressable onPress={onSave}>
        <MockText>{saveDisabled ? "save-off" : "save-on"}</MockText>
      </MockPressable>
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
jest.mock("@/components/translation-review-sheet", () => ({
  TranslationReviewSheet: ({
    onApply,
    onContinue,
  }: {
    onApply: (approved: { key: string; target: string; text: string }[]) => void;
    onContinue?: () => void;
  }) => (
    <MockView>
      <MockPressable onPress={onContinue}>
        <MockText>without</MockText>
      </MockPressable>
      <MockPressable
        onPress={() => {
          onApply([
            { key: "title", target: "en", text: "Dinner" },
            { key: "body", target: "en", text: "Ready" },
          ]);
          onContinue?.();
        }}
      >
        <MockText>with</MockText>
      </MockPressable>
    </MockView>
  ),
}));
jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));
jest.mock("@/lib/translations", () => ({
  ...jest.requireActual("@/lib/translations"),
  fetchTranslationAvailability: jest.fn().mockResolvedValue(false),
}));

import { AnnouncementFormModal } from "@/components/announcement-form-modal";
import { fetchTranslationAvailability } from "@/lib/translations";
import { renderMobile } from "./render";

it("states the recipients and blocks saving without any destination (H50)", async () => {
  await renderMobile(<AnnouncementFormModal visible onClose={jest.fn()} onSubmit={jest.fn()} />);
  expect(screen.getByText("announcementDestinations")).toBeTruthy();
  expect(screen.getByText("save-on")).toBeTruthy();

  await fireEvent.press(screen.getByText("announcementNotifyLabel"));

  expect(screen.getByText("announcementNeedsDestination")).toBeTruthy();
  expect(screen.getByText("save-off")).toBeTruthy();
});

describe("translations before publishing (H50, #2094)", () => {
  const spanish = { es: { title: "Cena", body: "Lista" } };
  async function write() {
    jest.mocked(fetchTranslationAvailability).mockResolvedValue(true);
    const onSubmit = jest.fn().mockResolvedValue(undefined);
    await renderMobile(<AnnouncementFormModal visible onClose={jest.fn()} onSubmit={onSubmit} />);
    await fireEvent.changeText(screen.getByLabelText("announcementTitleLabel"), "Cena");
    await fireEvent.changeText(screen.getByLabelText("announcementBodyLabel"), "Lista");
    await fireEvent.press(screen.getByText("save-on"));
    expect(onSubmit).not.toHaveBeenCalled();
    return onSubmit;
  }

  it("sends it once, with the approved translations", async () => {
    const onSubmit = await write();
    await fireEvent.press(screen.getByText("with"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].translations).toEqual({
      ...spanish,
      en: { title: "Dinner", body: "Ready" },
    });
  });

  it("sends it as written when nobody wants them", async () => {
    const onSubmit = await write();
    await fireEvent.press(screen.getByText("without"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0][0].translations).toEqual(spanish);
  });
});
