import { act, renderHook, waitFor } from "@testing-library/react-native";
import { useRead } from "./use-read";

it("reports a failed read, then delivers the value on retry (H59)", async () => {
  const read = jest.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue("ok");
  const onValue = jest.fn();
  const { result } = await renderHook(() => useRead(read, onValue));
  await waitFor(() => expect(result.current.error?.message).toBe("down"));

  await act(() => result.current.retry());

  expect(result.current.error).toBeNull();
  expect(onValue).toHaveBeenCalledWith("ok");
});

it("drops the answer of a read that was turned off (H59)", async () => {
  let fail: (cause: Error) => void = () => {};
  const read = () => new Promise<string>((_, reject) => (fail = reject));
  const { result, rerender } = await renderHook(
    ({ on }: { on: boolean }) => useRead(on ? read : null, () => {}),
    { initialProps: { on: true } },
  );
  await rerender({ on: false });
  await act(async () => fail(new Error("late")));
  expect(result.current.error).toBeNull();
});
