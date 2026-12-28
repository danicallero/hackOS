import { RequestTimeoutError } from "@hackos/shared/request-timeout";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react-native";
import { type ComponentProps, type ReactNode, useState } from "react";
import { Pressable as MockPressable, View as MockView, StyleSheet } from "react-native";
import type { AdminScheduleItem } from "@/lib/schedule";

const mockAlert = jest.fn();
const mockSaveTranslations = jest.fn();
const mockDelete = jest.fn();

jest.mock("expo-router", () => ({
  ...jest.requireActual("expo-router"),
  useIsFocused: () => true,
}));
jest.mock("@/lib/auth-client", () => ({ authClient: {} }));
jest.mock("@/lib/api", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
  apiFetch: jest.fn(),
}));
jest.mock("@/lib/alert", () => ({ alert: (...args: unknown[]) => mockAlert(...args) }));
jest.mock("@/components/app-menu", () => ({
  MenuView: ({
    accessibilityLabel,
    actions,
    onPressAction,
    children,
  }: {
    accessibilityLabel: string;
    actions: { id: string; title: string }[];
    onPressAction: (event: { nativeEvent: { event: string } }) => void;
    children: ReactNode;
  }) =>
    actions.some((action) => action.id === "gl") ? (
      <MockView>
        {actions.map((action) => (
          <MockPressable
            accessibilityLabel={`${accessibilityLabel.split(",")[0]} > ${action.title}`}
            key={action.id}
            onPress={() => onPressAction({ nativeEvent: { event: action.id } })}
          />
        ))}
        {children}
      </MockView>
    ) : null,
}));
jest.mock(
  "@/components/native-form-sheet",
  () => require("../schedule-detail-mocks").nativeFormSheet,
);
jest.mock("@/components/date-time-field", () => ({
  DateTimeField: () => null,
  DateTimeValueRow: () => null,
}));
jest.mock("@/components/glass-view", () => ({
  GlassView: ({ children }: { children: ReactNode }) => <MockView>{children}</MockView>,
  isRealLiquidGlassAvailable: () => true,
}));
jest.mock("@/components/symbol", () => ({ SymbolView: () => null }));
jest.mock("@/components/pressable-feedback", () => ({
  PressableFeedback: ({
    accessibilityLabel,
    children,
    onPress,
  }: {
    accessibilityLabel?: string;
    children: ReactNode;
    onPress: () => void;
  }) => (
    <MockPressable
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      onPress={onPress}
    >
      {children}
    </MockPressable>
  ),
}));
jest.mock("@/components/app-activity-indicator", () => ({ AppActivityIndicator: () => null }));
jest.mock("@/components/native-ui", () => ({
  ActionButton: require("./native-ui-mocks").nativeUi.ActionButton,
  FieldRow: jest.requireActual("@/components/native-ui").FieldRow,
  FieldInput: jest.requireActual("@/components/native-ui").FieldInput,
  InfoRow: jest.requireActual("@/components/native-ui").InfoRow,
  ToggleRow: jest.requireActual("@/components/native-ui").ToggleRow,
  MenuRow: jest.requireActual("@/components/native-ui").MenuRow,
  ROW_SYMBOL_INSET: jest.requireActual("@/components/native-ui").ROW_SYMBOL_INSET,
  ROW_SYMBOL_SIZE: jest.requireActual("@/components/native-ui").ROW_SYMBOL_SIZE,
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
  FormModalPeoplePicker: () => null,
  IMMERSIVE_HEADER_BAND: 0,
  ImmersiveHeader: () => null,
  FormModalTranslationsDisclosure: () => null,
}));
jest.mock("@/components/schedule-links-fields", () => ({
  CompaniesField: () => null,
  SpeakersField: () => null,
  chosenCompanies: () => [],
  useCompanies: () => ({ options: [], available: false, read: { error: null } }),
}));
let mockLanguage = "en";
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    language: mockLanguage,
    t: (key: string, params?: Record<string, string>) =>
      params
        ? `${key} ${Object.values(params).join(" ")}`
        : ({
            scheduleTitleLabel: "Title",
            scheduleLocationLabel: "Place",
            mobileStatesScheduleTranslationsError: "Saved, but the translations weren't.",
          }[key] ?? key),
  }),
}));
jest.mock("@/components/translation-review-sheet", () => ({ TranslationReviewSheet: () => null }));
jest.mock("@/lib/translations", () => ({
  ...jest.requireActual("@/lib/translations"),
  fetchTranslationAvailability: jest.fn().mockResolvedValue(false),
}));
jest.mock("@/lib/schedule", () => ({
  ...jest.requireActual("@/lib/schedule"),
  saveScheduleTranslations: (...args: unknown[]) => mockSaveTranslations(...args),
  deleteScheduleItem: (...args: unknown[]) => mockDelete(...args),
  fetchScheduleRsvp: jest.fn().mockResolvedValue(null),
  fetchScheduleAudienceRoles: jest.fn().mockResolvedValue([]),
}));

import type { ScheduleInput, ScheduleTranslations } from "@hackos/shared/schedule-form";
import {
  ScheduleFormModal,
  scheduleItemToForm,
  scheduleItemToTranslations,
} from "@/components/schedule-form-modal";
import { ApiError } from "@/lib/api";
import { currentError } from "@/lib/error-toast";
import { fetchScheduleAudienceRoles, fetchScheduleRsvp } from "@/lib/schedule";
import { fetchTranslationAvailability } from "@/lib/translations";
import { renderMobile } from "./render";

const saved = { id: 42, title: "Opening" } as unknown as AdminScheduleItem;

const baseForm = {
  title: "Opening",
  description: null,
  titleLanguage: "en",
  locationI18n: { en: "", es: "", gl: "" },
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
} as never;

function renderForm(props: Partial<ComponentProps<typeof ScheduleFormModal>> = {}) {
  return renderMobile(
    <ScheduleFormModal
      visible
      onClose={jest.fn()}
      initial={baseForm}
      onSubmit={jest.fn().mockResolvedValue(saved)}
      onSaved={jest.fn()}
      {...props}
    />,
  );
}

const spanish = { es: { title: "Apertura", description: null } };

beforeEach(() => {
  mockAlert.mockClear();
  mockSaveTranslations.mockReset();
  mockLanguage = "en";
});

describe("schedule form: new entry saved, translations failed", () => {
  it("closes on the saved entry and says the translations are missing, so a retry cannot create it twice", async () => {
    mockSaveTranslations.mockRejectedValue(new Error("translations down"));
    const onSubmit = jest.fn().mockResolvedValue(saved);
    const onSaved = jest.fn();
    await renderForm({ initialTranslations: spanish, onSubmit, onSaved });
    await fireEvent.press(screen.getByLabelText("save-form"));

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(saved));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(currentError()?.message).toBe("Saved, but the translations weren't.");
    // The form handed the entry back instead of staying open in create mode.
    expect(onSaved).toHaveBeenCalledTimes(1);
  });

  it("reports the saved entry once when everything succeeds, with no warning", async () => {
    const withTranslations = { ...saved, titleI18n: { es: "Apertura" } } as AdminScheduleItem;
    mockSaveTranslations.mockResolvedValue(withTranslations);
    const onSaved = jest.fn();
    await renderForm({ initialTranslations: spanish, onSaved });
    await fireEvent.press(screen.getByLabelText("save-form"));

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(withTranslations));
    expect(mockAlert).not.toHaveBeenCalled();
  });
});

describe("schedule form: writing language", () => {
  it("centres the language on the title's first line, at the card's own inset (H55, #1974)", async () => {
    await renderForm();
    const title = StyleSheet.flatten(screen.getByLabelText("Title").props.style);
    const language = screen.getByTestId("title-language");
    expect(language).toHaveStyle({ height: title.minHeight, justifyContent: "center" });
    expect(language.parent).toHaveStyle({ paddingRight: title.padding });
  });

  it("keeps the title typed under another language as that translation, not the item's title", async () => {
    mockSaveTranslations.mockResolvedValue(saved);
    const onSubmit = jest.fn().mockResolvedValue(saved);
    await renderForm({ onSubmit });
    expect(screen.getByDisplayValue("Opening")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("Title > languageMissing galicianTag"));
    expect(screen.queryByDisplayValue("Opening")).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Title"), "Apertura");
    await fireEvent.press(screen.getByLabelText("save-form"));

    await waitFor(() => expect(mockSaveTranslations).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0].title).toBe("Opening");
    expect(mockSaveTranslations.mock.calls[0][1]).toEqual({ gl: { title: "Apertura" } });
  });
});

describe("schedule form: the language a text is filed under (H50)", () => {
  async function submitted(onSubmit: jest.Mock) {
    await fireEvent.press(screen.getByLabelText("save-form"));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    return onSubmit.mock.calls[0][0];
  }

  it("creates in the language on screen", async () => {
    mockLanguage = "gl";
    const onSubmit = jest.fn().mockResolvedValue(saved);
    await renderForm({ initial: undefined, onSubmit });
    await fireEvent.changeText(screen.getByLabelText("Title"), "Apertura");
    expect(await submitted(onSubmit)).toMatchObject({ title: "Apertura", titleLanguage: "gl" });
  });

  it("keeps what was typed, in its language, when the screen changes before saving", async () => {
    const onSubmit = jest.fn().mockResolvedValue(saved);
    let renderAgain = () => {};
    function Host() {
      const [, setCount] = useState(0);
      renderAgain = () => setCount((count) => count + 1);
      return (
        <ScheduleFormModal visible onClose={jest.fn()} initial={baseForm} onSubmit={onSubmit} />
      );
    }
    await renderMobile(<Host />);
    await fireEvent.changeText(screen.getByLabelText("Title"), "Opening night");
    mockLanguage = "es";
    await act(async () => renderAgain());
    expect(await submitted(onSubmit)).toMatchObject({
      title: "Opening night",
      titleLanguage: "en",
    });
  });

  it("moves a misfiled text and removes it from the language it leaves", async () => {
    const onSubmit = jest.fn().mockResolvedValue(saved);
    await renderForm({ scheduleId: 42, onSubmit });
    await fireEvent.press(screen.getByLabelText("Title > textIsInLanguage spanishTag"));
    expect(screen.getByDisplayValue("Opening")).toBeTruthy();
    expect(await submitted(onSubmit)).toMatchObject({
      title: "Opening",
      titleLanguage: "es",
      translations: { en: null },
    });
    expect(mockSaveTranslations).not.toHaveBeenCalled();
  });

  it("swaps with the text the other language already has", async () => {
    const onSubmit = jest.fn().mockResolvedValue(saved);
    await renderForm({ scheduleId: 42, initialTranslations: spanish, onSubmit });
    await fireEvent.press(screen.getByLabelText("Title > swapTextWithLanguage spanishTag"));
    expect(await submitted(onSubmit)).toMatchObject({
      title: "Apertura",
      titleLanguage: "en",
      translations: { es: { title: "Opening" } },
    });
  });
});

describe("schedule form: the languages of the location (H50, #2089)", () => {
  const stored = {
    ...saved,
    description: "Doors at ten",
    primaryLanguage: "es",
    title: "Apertura",
    titleI18n: { gl: "Abertura" },
    descriptionI18n: { gl: "Portas ás dez" },
    location: "Sala",
    locationI18n: { es: "Sala", gl: "", en: "" },
    startsAt: "2026-08-29T20:00:00.000Z",
    endsAt: "2026-08-29T21:00:00.000Z",
  } as unknown as AdminScheduleItem;

  const openItem = (item: AdminScheduleItem, onSubmit: jest.Mock) =>
    renderForm({
      scheduleId: 42,
      initial: scheduleItemToForm(item, "es"),
      initialTranslations: scheduleItemToTranslations(item, "es"),
      onSubmit,
    });
  async function submitted(onSubmit: jest.Mock) {
    await fireEvent.press(screen.getByLabelText("save-form"));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    return onSubmit.mock.calls[0][0] as ScheduleInput & { translations: ScheduleTranslations };
  }

  it("says beside each text its field, its language and what it lacks", async () => {
    await openItem(stored, jest.fn());
    const language = "scheduleWritingLanguage: spanishTag";
    expect(
      screen.getByLabelText(`Place, ${language}, missingInLanguages galicianTag and englishTag`),
    ).toBeTruthy();
    expect(screen.getByLabelText(`Title, ${language}, missingInLanguages englishTag`)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/^scheduleDescriptionLabel/));
    expect(
      screen.getByLabelText(`scheduleDescriptionLabel, ${language}, missingInLanguages englishTag`),
    ).toBeTruthy();
  });

  it("writes it in two languages, saves both and shows them again", async () => {
    const onSubmit = jest.fn().mockResolvedValue(saved);
    const view = await openItem(stored, onSubmit);
    await fireEvent.changeText(screen.getByLabelText("Place"), "Aula magna");
    await fireEvent.press(screen.getByLabelText("Place > languageMissing galicianTag"));
    // The language is the whole form's.
    expect(screen.getByDisplayValue("Abertura")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Place"), "Aula magna, planta baixa");
    const sent = await submitted(onSubmit);
    expect(sent.locationI18n).toEqual({ es: "Aula magna", gl: "Aula magna, planta baixa", en: "" });
    await view.unmount();

    await openItem({ ...stored, locationI18n: sent.locationI18n }, jest.fn());
    expect(screen.getByLabelText("Place").props.value).toBe("Aula magna");
    await fireEvent.press(screen.getByLabelText("Place > galicianTag"));
    expect(screen.getByLabelText("Place").props.value).toBe("Aula magna, planta baixa");
  });

  it("keeps every translation written elsewhere when another field changes", async () => {
    const onSubmit = jest.fn().mockResolvedValue(saved);
    const locationI18n = { es: "Sala", gl: "Sala", en: "Room" };
    await openItem({ ...stored, locationI18n }, onSubmit);
    await fireEvent.changeText(screen.getByLabelText("Title"), "Inauguración");
    expect(await submitted(onSubmit)).toMatchObject({
      title: "Inauguración",
      description: "Doors at ten",
      locationI18n,
      translations: { gl: { title: "Abertura", description: "Portas ás dez" } },
    });
  });

  it("keeps a location stored as one text, in the language of the activity", async () => {
    const onSubmit = jest.fn().mockResolvedValue(saved);
    await openItem({ ...stored, location: "Aula 2.4", locationI18n: null }, onSubmit);
    await fireEvent.changeText(screen.getByLabelText("Title"), "Inauguración");
    expect((await submitted(onSubmit)).locationI18n).toEqual({ es: "Aula 2.4", gl: "", en: "" });
  });
});

describe("schedule form: automatic translation (H50)", () => {
  it("offers it beside the language menu only after the text changes", async () => {
    jest.mocked(fetchTranslationAvailability).mockResolvedValueOnce(true);
    await renderForm({ onSubmit: jest.fn() });
    expect(screen.queryByLabelText("translateAll, Title")).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Title"), "Opening night");
    expect(await screen.findByLabelText("translateAll, Title")).toBeTruthy();
    expect(screen.queryByLabelText("translateAll, Place")).toBeNull();
    await fireEvent.changeText(screen.getByLabelText("Title"), "Opening");
    expect(screen.queryByLabelText("translateAll, Title")).toBeNull();
  });
});

describe("schedule form: when it is published (H59)", () => {
  const publishAt = "2026-08-20T09:30:00.000Z";
  const scheduled = { ...(baseForm as object), visibility: "hidden", publishAt } as never;
  async function savedValues(initial: never, choice?: string) {
    const onSubmit = jest.fn().mockResolvedValue(saved);
    await renderForm({ initial, onSubmit });
    if (choice) {
      await fireEvent.press(screen.getByLabelText(/^schedulePublishingLabel/));
      await fireEvent.press(screen.getByLabelText(choice));
    }
    await fireEvent.press(screen.getByLabelText("save-form"));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    return onSubmit.mock.calls[0][0];
  }

  it("keeps the date of an entry waiting to be published", async () => {
    expect(await savedValues(scheduled)).toMatchObject({ publishAt, visibility: "hidden" });
  });

  it("sends a date when the publication is scheduled from the form", async () => {
    const before = Date.now();
    const values = await savedValues(baseForm, "scheduleVisibilityScheduled");
    expect(values.visibility).toBe("hidden");
    expect(new Date(values.publishAt).getTime()).toBeGreaterThan(before);
  });

  it("drops the date when the entry goes back to draft, so it is never published alone", async () => {
    expect(await savedValues(scheduled, "scheduleDraftBadge")).toMatchObject({
      publishAt: null,
      visibility: "hidden",
    });
  });
});

describe("schedule form: delete (H59)", () => {
  it("deletes the entry only after the confirmation", async () => {
    mockDelete.mockResolvedValue(undefined);
    const onDeleted = jest.fn();
    await renderForm({ scheduleId: 7, onDeleted });
    await fireEvent.press(screen.getByText("scheduleDelete"));
    expect(mockDelete).not.toHaveBeenCalled();

    const buttons = mockAlert.mock.calls[0]?.[2] as { style?: string; onPress?: () => void }[];
    buttons.find((button) => button.style === "destructive")?.onPress?.();
    await waitFor(() => expect(onDeleted).toHaveBeenCalledWith(7));
    expect(mockDelete).toHaveBeenCalledWith(7);
  });
});

describe("schedule form: the roles of an activity (H59)", () => {
  const roles = jest.mocked(fetchScheduleAudienceRoles);

  it("says in the sheet that the roles did not load, and offers them after a retry", async () => {
    roles.mockRejectedValueOnce(new RequestTimeoutError());
    roles.mockResolvedValueOnce([{ id: 5, name: "Mentor" }]);
    await renderForm();
    await fireEvent.press(await screen.findByLabelText(/^scheduleFilterAudience/));
    const sheet = within(screen.getByTestId("roles-status"));
    await fireEvent.press(sheet.getByLabelText("retry"));
    await waitFor(() => expect(screen.getByText("Mentor")).toBeTruthy());
  });

  it("says there are no roles instead of opening an empty sheet", async () => {
    roles.mockResolvedValueOnce([]);
    await renderForm();
    await fireEvent.press(await screen.findByLabelText(/^scheduleFilterAudience/));
    expect(await screen.findByText("noRoles")).toBeTruthy();
  });
});

describe("schedule form: attendance settings that did not load (H59)", () => {
  const settings = {
    enabled: false,
    kinds: [],
    roleIds: [],
    nameI18n: null,
    descriptionI18n: null,
    rsvpDate: null,
    closesAt: null,
  };
  const askSwitch = async () => {
    await fireEvent.press(await screen.findByLabelText(/^scheduleAttendanceLabel/));
    return screen.findByLabelText("scheduleRsvpAsk");
  };

  it.each([
    ["an unexpected failure", () => new Error("not found")],
    ["a server fault", () => new ApiError("Internal error", 500)],
  ])("names them and does not take a choice it could not save after %s", async (_, failure) => {
    jest.mocked(fetchScheduleRsvp).mockRejectedValueOnce(failure());
    await renderForm({ scheduleId: 42 });
    expect(await screen.findByText("scheduleRsvpLoadError")).toBeTruthy();
    expect(await askSwitch()).toHaveProp("disabled", true);
  });

  it("takes it once they load, and always for a new activity", async () => {
    jest.mocked(fetchScheduleRsvp).mockResolvedValueOnce(settings);
    const view = await renderForm({ scheduleId: 42 });
    expect(await askSwitch()).toHaveProp("disabled", false);
    await view.unmount();
    await renderForm();
    expect(await askSwitch()).toHaveProp("disabled", false);
  });
});
