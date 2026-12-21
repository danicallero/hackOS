import { AppState, type AppStateStatus } from "react-native";
import { retryOnForeground } from "./retry-on-foreground";

it("runs a failed task again on foreground until it succeeds (H50)", async () => {
  let change: (state: AppStateStatus) => void = () => {};
  const remove = jest.fn();
  jest.spyOn(AppState, "addEventListener").mockImplementation((_type, listener) => {
    change = listener;
    return { remove } as never;
  });
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  const task = jest.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  const stop = retryOnForeground(task, "failed");
  await settle();
  change("background");
  expect(task).toHaveBeenCalledTimes(1);
  change("active");
  await settle();
  change("active");
  expect(task).toHaveBeenCalledTimes(2);
  expect(warn).toHaveBeenCalledTimes(1);
  stop();
  expect(remove).toHaveBeenCalled();
});
