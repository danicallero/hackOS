import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { useState } from "react";
import { Pressable as MockPressable } from "react-native";

const mockStored = new Map<string, string>();
const mockSuggest = jest.fn();
const mockApprove = jest.fn();
const mockAvailable = jest.fn();
let mockPathname = "/schedule";
jest.mock("expo-router", () => ({
  Color: jest.requireActual("expo-router").Color,
  usePathname: () => mockPathname,
}));
jest.mock("expo-sqlite/kv-store", () => ({
  __esModule: true,
  default: {
    getItem: async (key: string) => mockStored.get(key) ?? null,
    setItem: async (key: string, value: string) => void mockStored.set(key, value),
  },
}));
jest.mock("@/components/activity-hero", () => ({ activityTint: () => "navy" }));
jest.mock(
  "@/components/titled-glass-sheet",
  () => require("./translation-review-mocks").titledGlassSheet,
);
jest.mock("@/components/RequestFeedback", () => ({
  RequestFeedback: ({ error, onRetry }: { error?: Error | null; onRetry?: () => void }) =>
    error ? <MockPressable accessibilityLabel="retry" onPress={onRetry} /> : null,
}));
jest.mock("@/lib/i18n", () => require("./translation-review-mocks").echoedLocale);
jest.mock("@/lib/api", () => ({ ApiError: class extends Error {} }));
jest.mock("@/lib/translations", () => ({
  suggestTranslations: (texts: unknown[]) => mockSuggest(...texts),
  approveScheduleTranslations: (...args: unknown[]) => mockApprove(...args),
  fetchTranslationAvailability: () => mockAvailable(),
}));

import { useSavedTranslationReview } from "@/components/saved-translation-review";
import { currentError } from "@/lib/error-toast";
import { renderMobile } from "./render";

type Texts = { key: string; values: Record<"es" | "gl" | "en", string> };
type Item = Parameters<ReturnType<typeof useSavedTranslationReview>["offer"]>[0];

const item: Item = {
  id: 7,
  type: "talk",
  title: "Apertura",
  primaryLanguage: "es",
  titleI18n: { gl: "Abertura" },
  description: null,
  descriptionI18n: {},
  location: "Sala",
  locationI18n: { es: "Sala", gl: "Sala", en: "" },
};
const english: Record<string, string> = { title: "Opening", location: "Room" };
const translated = ({ key }: Texts) => ({
  key,
  source: "es",
  missing: ["en"],
  outdated: [],
  suggestions: { en: english[key] },
});
const change = (field: string, sourceText: string, targetText: string) => ({
  field,
  source: "es",
  sourceText,
  target: "en",
  previousText: "",
  targetText,
});

const onSaved = jest.fn();
let offer: (item: Item) => void;
let renderAgain: () => void;
function Host() {
  const [, setCount] = useState(0);
  renderAgain = () => setCount((count) => count + 1);
  const translations = useSavedTranslationReview(onSaved);
  offer = translations.offer;
  return translations.review;
}
async function save(saved = item) {
  await act(async () => offer(saved));
}
const isOpen = () => screen.queryByText("savedMissingTranslations") !== null;

beforeEach(async () => {
  mockStored.clear();
  mockPathname = "/schedule";
  onSaved.mockReset();
  mockSuggest.mockReset().mockImplementation(async (text: Texts) => [translated(text)]);
  mockApprove.mockReset().mockResolvedValue({ approved: 2 });
  mockAvailable.mockReset().mockResolvedValue(true);
  await renderMobile(<Host />);
});

describe("review after saving an activity (H50, #2089)", () => {
  it("saves every missing text with one approval", async () => {
    await save();
    await fireEvent.changeText(await screen.findByDisplayValue("Room"), "Main room");
    await fireEvent.press(screen.getByLabelText("saveTranslations"));
    await waitFor(() => expect(isOpen()).toBe(false));
    expect(mockApprove).toHaveBeenCalledTimes(1);
    expect(mockApprove).toHaveBeenCalledWith(7, [
      change("title", "Apertura", "Opening"),
      change("location", "Sala", "Main room"),
    ]);
    expect(onSaved).toHaveBeenCalled();
  });

  it("leaves them for later without saving, and asks again only once they change", async () => {
    await save();
    await fireEvent.press(await screen.findByLabelText("later"));
    await waitFor(() => expect(mockStored.size).toBe(1));
    expect(mockApprove).not.toHaveBeenCalled();
    await save();
    expect(isOpen()).toBe(false);

    await save({ ...item, title: "Inauguración" });
    expect(isOpen()).toBe(true);
  });

  it("does not open when nothing is missing or nothing can translate it", async () => {
    await save({
      ...item,
      titleI18n: { gl: "Abertura", en: "Opening" },
      locationI18n: { es: "Sala", gl: "Sala", en: "Room" },
    });
    expect(mockAvailable).not.toHaveBeenCalled();
    mockAvailable.mockResolvedValue(false);
    await save();
    expect(isOpen()).toBe(false);
  });

  it("never replaces a written translation with the rest: old and new are shown apart", async () => {
    mockSuggest.mockImplementation(async (text: Texts) => [
      text.key === "title"
        ? {
            ...translated(text),
            outdated: ["gl"],
            suggestions: { en: "Opening", gl: "Inauguración" },
          }
        : translated(text),
    ]);
    await save();
    expect(await screen.findByText("translationOutdated")).toBeTruthy();
    expect(screen.getByText("Abertura")).toBeTruthy();
    expect(screen.getByDisplayValue("Inauguración")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("saveTranslations"));
    await waitFor(() => expect(mockApprove).toHaveBeenCalled());
    expect(mockApprove.mock.calls[0][1].map((item: { target: string }) => item.target)).toEqual([
      "en",
      "en",
    ]);
  });

  it("keeps what was translated when a text fails, and retries only that one", async () => {
    mockSuggest.mockImplementation(async (text: Texts) => {
      if (text.key === "location") throw new Error("down");
      return [translated(text)];
    });
    await save();
    expect(await screen.findByDisplayValue("Opening")).toBeTruthy();
    expect(screen.queryByDisplayValue("Room")).toBeNull();

    mockSuggest.mockClear().mockImplementation(async (text: Texts) => [translated(text)]);
    await fireEvent.press(screen.getByLabelText("retry"));
    expect(await screen.findByDisplayValue("Room")).toBeTruthy();
    expect(mockSuggest).toHaveBeenCalledTimes(1);
  });

  it("can be left for later when nothing could be translated", async () => {
    mockSuggest.mockRejectedValue(new Error("down"));
    await save();
    expect(await screen.findByLabelText("retry")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText("later"));
    await waitFor(() => expect(isOpen()).toBe(false));
  });

  it("stays open with its texts when saving them fails", async () => {
    mockApprove.mockRejectedValue(new Error("down"));
    await save();
    await screen.findByDisplayValue("Room");
    await fireEvent.press(screen.getByLabelText("saveTranslations"));
    await waitFor(() => expect(currentError()?.message).toBe("couldNotApproveTranslation"));
    expect(screen.getByDisplayValue("Room")).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("waits for the form to leave", async () => {
    mockPathname = "/form-sheet";
    await save();
    expect(isOpen()).toBe(false);
    mockPathname = "/schedule";
    await act(async () => renderAgain());
    expect(isOpen()).toBe(true);
  });
});
