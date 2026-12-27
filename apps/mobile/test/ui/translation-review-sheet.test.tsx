import { TranslationDrafts } from "@hackos/shared/translation";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";

const mockSuggest = jest.fn();
const mockReviewed = jest.fn();
jest.mock(
  "@/components/titled-glass-sheet",
  () => require("./translation-review-mocks").titledGlassSheet,
);
jest.mock("@/lib/i18n", () => require("./translation-review-mocks").echoedLocale);
jest.mock("@/lib/api", () => ({ ApiError: class extends Error {} }));
jest.mock("@/lib/translations", () => ({
  suggestTranslations: (...args: unknown[]) => mockSuggest(...args),
  recordReviewed: (...args: unknown[]) => mockReviewed(...args),
}));

import { TranslationReviewSheet } from "@/components/translation-review-sheet";
import { currentError } from "@/lib/error-toast";
import { renderMobile } from "./render";

const texts = [{ key: "title", label: "Title", values: { es: "Hola", gl: "Ola", en: "" } }];

beforeEach(() => {
  mockSuggest
    .mockReset()
    .mockResolvedValue([
      { key: "title", source: "es", missing: ["en"], outdated: [], suggestions: { en: "Hello" } },
    ]);
  mockReviewed.mockReset().mockResolvedValue({ recorded: 1 });
});

it("hands over only the edited text that was approved, then closes (H50)", async () => {
  const onApply = jest.fn();
  const onClose = jest.fn();
  await renderMobile(
    <TranslationReviewSheet
      drafts={new TranslationDrafts()}
      texts={texts}
      onApply={onApply}
      onClose={onClose}
    />,
  );
  const field = await screen.findByLabelText("Title, englishTag");
  expect(onApply).not.toHaveBeenCalled();

  await fireEvent.changeText(field, "Hi");
  await fireEvent.press(screen.getByLabelText("approveTranslation, Title, englishTag"));

  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(onApply).toHaveBeenCalledWith([{ key: "title", target: "en", text: "Hi" }]);
  expect(mockReviewed).toHaveBeenCalledWith([
    { source: "es", sourceText: "Hola", target: "en", targetText: "Hi" },
  ]);
});

it("keeps the text pending when the approval fails (H50)", async () => {
  mockReviewed.mockRejectedValue(new Error("down"));
  const onApply = jest.fn();
  await renderMobile(
    <TranslationReviewSheet
      drafts={new TranslationDrafts()}
      texts={texts}
      onApply={onApply}
      onClose={jest.fn()}
    />,
  );
  await fireEvent.press(await screen.findByLabelText("approveTranslation, Title, englishTag"));
  await waitFor(() => expect(currentError()?.message).toBe("couldNotApproveTranslation"));
  expect(onApply).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue("Hello")).toBeTruthy();
});

it("retries the approval with the text corrected after the failure (H50, #2120)", async () => {
  mockReviewed.mockRejectedValueOnce(new Error("down"));
  const onApply = jest.fn();
  await renderMobile(
    <TranslationReviewSheet
      drafts={new TranslationDrafts()}
      texts={texts}
      onApply={onApply}
      onClose={jest.fn()}
    />,
  );
  const field = await screen.findByLabelText("Title, englishTag");
  await fireEvent.press(screen.getByLabelText("approveTranslation, Title, englishTag"));
  await waitFor(() => expect(currentError()?.onRetry).toBeDefined());
  await fireEvent.changeText(field, "Hi there");
  await act(async () => currentError()?.onRetry?.());
  expect(onApply).toHaveBeenCalledWith([{ key: "title", target: "en", text: "Hi there" }]);
});

it("shows the original and what a translation would replace, and can keep it (H50)", async () => {
  mockSuggest.mockResolvedValue([
    {
      key: "title",
      source: "es",
      missing: [],
      outdated: [],
      suggestions: { gl: "Ola a todos", en: "Hello all" },
    },
  ]);
  const onApply = jest.fn();
  await renderMobile(
    <TranslationReviewSheet
      drafts={new TranslationDrafts()}
      texts={[{ key: "title", label: "Title", values: { es: "Hola", gl: "Ola", en: "Hello" } }]}
      onApply={onApply}
      onClose={jest.fn()}
    />,
  );
  expect(await screen.findByText("Hola")).toBeTruthy();
  expect(screen.getByText("Ola")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("translationKeepCurrent, Title, galicianTag"));
  expect(screen.queryByText("Ola")).toBeNull();
  await fireEvent.press(screen.getByLabelText("approveTranslation, Title, englishTag"));
  await waitFor(() =>
    expect(onApply).toHaveBeenCalledWith([{ key: "title", target: "en", text: "Hello all" }]),
  );
});

it("approves everything from the button of a tinted form's sheet (H50)", async () => {
  const onApply = jest.fn();
  const onClose = jest.fn();
  await renderMobile(
    <TranslationReviewSheet
      drafts={new TranslationDrafts()}
      texts={texts}
      tint="navy"
      onApply={onApply}
      onClose={onClose}
    />,
  );
  await fireEvent.press(await screen.findByLabelText("approveAllTranslations 1"));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(onApply).toHaveBeenCalledWith([{ key: "title", target: "en", text: "Hello" }]);
});

it("reopens with the corrected result, without asking again, after approving one language (H50)", async () => {
  mockSuggest.mockResolvedValue([
    {
      key: "title",
      source: "es",
      missing: ["gl", "en"],
      outdated: [],
      suggestions: { gl: "Ola", en: "Hello" },
    },
  ]);
  const drafts = new TranslationDrafts();
  const onClose = jest.fn();
  const values = { es: "Hola", gl: "", en: "" };
  const view = await renderMobile(
    <TranslationReviewSheet
      drafts={drafts}
      texts={[{ key: "title", label: "Title", values }]}
      onApply={(approved) => expect(drafts.approve(approved)).toEqual([])}
      onClose={onClose}
    />,
  );
  await fireEvent.changeText(await screen.findByLabelText("Title, englishTag"), "Hi");
  await fireEvent.press(screen.getByLabelText("approveTranslation, Title, galicianTag"));
  expect(await screen.findByText("translationApproved")).toBeTruthy();
  expect(onClose).not.toHaveBeenCalled();
  await view.unmount();

  await renderMobile(
    <TranslationReviewSheet
      drafts={drafts}
      texts={[{ key: "title", label: "Title", values: { ...values, gl: "Ola" } }]}
      onApply={jest.fn()}
      onClose={onClose}
    />,
  );
  expect(await screen.findByDisplayValue("Hi")).toBeTruthy();
  expect(screen.queryByLabelText("approveTranslation, Title, galicianTag")).toBeNull();
  expect(mockSuggest).toHaveBeenCalledTimes(1);
});
