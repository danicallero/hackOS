import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { Text as MockText, View as MockView } from "react-native";

const mockSuggest = jest.fn();
const mockReviewed = jest.fn();
jest.mock("@/components/titled-glass-sheet", () => ({
  TitledGlassSheet: ({ children }: { children: ReactNode }) => <MockView>{children}</MockView>,
}));
jest.mock("@/components/RequestFeedback", () => ({
  RequestFeedback: ({ error }: { error?: Error | null }) =>
    error ? <MockText>{error.message}</MockText> : null,
}));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    language: "es",
    t: (key: string, params?: Record<string, unknown>) =>
      params ? `${key} ${Object.values(params).join(" ")}` : key,
  }),
}));
jest.mock("@/lib/translations", () => ({
  suggestTranslations: (...args: unknown[]) => mockSuggest(...args),
  recordReviewed: (...args: unknown[]) => mockReviewed(...args),
}));

import { TranslationReviewSheet } from "@/components/translation-review-sheet";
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
  await renderMobile(<TranslationReviewSheet texts={texts} onApply={onApply} onClose={onClose} />);
  const field = await screen.findByLabelText("Title, englishTag");
  expect(onApply).not.toHaveBeenCalled();

  await fireEvent.changeText(field, "Hi");
  await fireEvent.press(screen.getByLabelText("approveTranslationOf Title, englishTag"));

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
    <TranslationReviewSheet texts={texts} onApply={onApply} onClose={jest.fn()} />,
  );
  await fireEvent.press(await screen.findByLabelText("approveTranslationOf Title, englishTag"));
  expect(await screen.findByText("down")).toBeTruthy();
  expect(onApply).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue("Hello")).toBeTruthy();
});
