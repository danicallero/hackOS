jest.mock("@/lib/auth-client", () => ({ authClient: {} }));

import { act, fireEvent, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { ErrorToastHost } from "@/components/error-toast-host";
import { ApiError } from "@/lib/api";
import { currentError, resetErrorToast, showError } from "@/lib/error-toast";
import { showFailure } from "@/lib/show-failure";
import { colors } from "@/theme";
import { renderMobile } from "./render";

beforeEach(() => {
  jest.useFakeTimers();
  resetErrorToast();
});
afterEach(() => {
  jest.useRealTimers();
});

describe("ErrorToastHost (H55)", () => {
  it("shows a reported failure and leaves after 5 s", async () => {
    await renderMobile(<ErrorToastHost />);
    expect(screen.queryByRole("alert")).toBeNull();
    await act(async () => showError("couldNotSave"));
    expect(screen.getByText("couldNotSave")).toBeTruthy();
    let glass = screen.getByRole("alert");
    while (glass.props.tintColor === undefined && glass.parent) glass = glass.parent;
    expect(glass.props.tintColor ?? StyleSheet.flatten(glass.props.style).backgroundColor).toBe(
      colors.destructiveGlassTint,
    );
    expect(screen.queryByText("Retry")).toBeNull();
    await act(async () => jest.advanceTimersByTime(5000));
    expect(screen.queryByText("couldNotSave")).toBeNull();
  });

  it("never fades the glass, which would erase the pill, and stays under the header", async () => {
    await renderMobile(<ErrorToastHost />);
    await act(async () => showError("couldNotSave"));
    const tops: number[] = [];
    for (let node = screen.getByRole("alert").parent; node; node = node.parent) {
      const style = StyleSheet.flatten(node.props.style) ?? {};
      expect(style).not.toHaveProperty("opacity");
      if (typeof style.top === "number") tops.push(style.top);
    }
    expect(tops[0]).toBeGreaterThanOrEqual(47 + 44);
  });

  it("a tap dismisses it", async () => {
    await renderMobile(<ErrorToastHost />);
    await act(async () => showError("couldNotSave"));
    await fireEvent.press(screen.getByRole("alert"));
    expect(screen.queryByText("couldNotSave")).toBeNull();
  });

  it("runs the retry once, dismisses, and stays 8 s while untouched", async () => {
    const onRetry = jest.fn();
    await renderMobile(<ErrorToastHost />);
    await act(async () => showError({ message: "couldNotSave", onRetry }));
    await act(async () => jest.advanceTimersByTime(7000));
    expect(screen.getByText("couldNotSave")).toBeTruthy();
    await fireEvent.press(screen.getByText("Retry"));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("couldNotSave")).toBeNull();
  });

  it("pauses the countdown while a finger is on it", async () => {
    await renderMobile(<ErrorToastHost />);
    await act(async () => showError("couldNotSave"));
    let pill = screen.getByRole("alert");
    while (!pill.props.onTouchStart && pill.parent) pill = pill.parent;
    await act(async () => pill.props.onTouchStart());
    await act(async () => jest.advanceTimersByTime(20000));
    expect(screen.getByText("couldNotSave")).toBeTruthy();
    await act(async () => pill.props.onTouchEnd());
    await act(async () => jest.advanceTimersByTime(5000));
    expect(screen.queryByText("couldNotSave")).toBeNull();
  });

  it("offers Retry only for transient failures", () => {
    const retry = jest.fn();
    showFailure(new ApiError("nope", 403), "refused", retry);
    expect(currentError()?.onRetry).toBeUndefined();
    showFailure(new ApiError("down", 503), "down", retry);
    expect(currentError()?.onRetry).toBe(retry);
    showFailure(new Error("offline"), "offline");
    expect(currentError()?.onRetry).toBeUndefined();
  });

  it("only the most recently mounted host draws", async () => {
    await renderMobile(
      <>
        <ErrorToastHost />
        <ErrorToastHost />
      </>,
    );
    await act(async () => showError("couldNotSave"));
    expect(screen.getAllByText("couldNotSave")).toHaveLength(1);
  });
});
