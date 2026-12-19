import { renderHook } from "@testing-library/react-native";
import { usePressOnce } from "./use-press-once";

describe("usePressOnce (#935)", () => {
  it("accepts one press, ignores the repeats of the next beat, then accepts again", async () => {
    const now = jest.spyOn(Date, "now").mockReturnValue(10_000);
    const { result } = await renderHook(() => usePressOnce());
    expect(result.current()).toBe(true);
    expect(result.current()).toBe(false);
    now.mockReturnValue(10_900);
    expect(result.current()).toBe(false);
    now.mockReturnValue(11_000);
    expect(result.current()).toBe(true);
    now.mockRestore();
  });
});
