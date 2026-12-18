import { fireEvent, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { DiaryNoteEditor } from "@/components/diary-note-editor";
import { renderMobile } from "./render";

jest.mock("@/lib/auth-client", () => ({ authClient: {} }));
jest.mock("@/lib/api", () => ({ ApiError: class ApiError extends Error {}, apiFetch: jest.fn() }));
// iOS presents the sheet as a route of its own: here its content renders in place.
jest.mock("@/components/native-form-sheet", () => ({
  NativeFormSheet: ({ content }: { content: ReactNode }) => content,
}));

// #935: the note opens on the glass sheet of the activity creator's pickers.
describe("DiaryNoteEditor (#935)", () => {
  const open = async (initialNote: string | null) => {
    const onSave = jest.fn();
    const onClose = jest.fn();
    await renderMobile(
      <DiaryNoteEditor visible initialNote={initialNote} onClose={onClose} onSave={onSave} />,
    );
    return { onSave, onClose };
  };

  it("saves itself a moment after typing stops, without closing", async () => {
    const { onSave, onClose } = await open("Met at the booth");
    const field = await screen.findByTestId("diary-note-field");
    jest.useFakeTimers();
    await fireEvent.changeText(field, "Follow up");
    expect(onSave).not.toHaveBeenCalled();
    jest.advanceTimersByTime(800);
    expect(onSave).toHaveBeenCalledWith("Follow up");
    expect(onClose).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText("Confirm"));
    expect(onSave).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });

  it("keeps what was written when it closes", async () => {
    const { onSave, onClose } = await open("Met at the booth");
    await fireEvent.changeText(
      await screen.findByTestId("diary-note-field"),
      "Follow up on Friday",
    );
    await fireEvent.press(screen.getByLabelText("Confirm"));
    expect(onSave).toHaveBeenCalledWith("Follow up on Friday");
    expect(onClose).toHaveBeenCalled();
  });

  it("closes without saving when nothing changed", async () => {
    const { onSave, onClose } = await open("Met at the booth");
    await screen.findByTestId("diary-note-field");
    await fireEvent.press(screen.getByLabelText("Confirm"));
    expect(onClose).toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });
});
