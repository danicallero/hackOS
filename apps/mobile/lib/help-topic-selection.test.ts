import { act, renderHook } from "@testing-library/react-native";
import { seedTopicSelection, setTopicSelection, useTopicSelection } from "./help-topic-selection";

describe("help topic draft (H61, H64)", () => {
  it("restores a discarded visit", async () => {
    seedTopicSelection([{ id: 1, name: "Frontend" }], 5);
    const { result } = await renderHook(() => useTopicSelection());
    const opening = result.current;
    await act(async () => setTopicSelection([]));
    expect(result.current.selected).toEqual([]);
    await act(async () => setTopicSelection(opening.selected));
    expect(result.current.selected).toEqual([{ id: 1, name: "Frontend" }]);
  });
});
