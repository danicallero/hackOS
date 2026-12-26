import { act, renderHook } from "@testing-library/react-native";
import { usePullRefresh } from "@/components/app-refresh-control";

it("spins from the pull until the read ends (H55)", async () => {
  let finish = () => {};
  const read = jest.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const { result } = await renderHook(() => usePullRefresh(read));
  expect(result.current.props.refreshing).toBe(false);

  await act(async () => result.current.props.onRefresh?.());
  expect(read).toHaveBeenCalledTimes(1);
  expect(result.current.props.refreshing).toBe(true);

  await act(async () => finish());
  expect(result.current.props.refreshing).toBe(false);
});
