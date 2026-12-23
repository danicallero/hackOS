import { getByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { DateTimeInput } from "./datetime-input";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));
vi.mock("@/lib/event-time", () => ({ useEventZoneHint: () => "UTC" }));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

it("allows keyboard users to clear a date and associates both date and time with errors", async () => {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const change = vi.fn();
  try {
    act(() =>
      root.render(
        <>
          <label htmlFor="start">Starts</label>
          <DateTimeInput
            id="start"
            value="2026-11-01T12:00"
            onChange={change}
            aria-invalid
            aria-describedby="start-error"
          />
          <p id="start-error">Choose a later start</p>
        </>,
      ),
    );
    const clear = getByRole(host, "button", { name: "clearDate" });
    expect(clear.tabIndex).toBe(0);
    const time = host.querySelector('input[type="time"]');
    expect(time?.getAttribute("aria-invalid")).toBe("true");
    expect(time?.getAttribute("aria-describedby")).toBe("start-error start-zone");
    expect(host.querySelector("#start-zone")?.textContent).toBe("UTC");
    clear.focus();
    await act(async () => userEvent.keyboard("{Enter}"));
    expect(change).toHaveBeenCalledWith("");
  } finally {
    act(() => root.unmount());
    host.remove();
  }
});

it("bounds the time on a suggested boundary day before anything is stored", () => {
  const host = document.createElement("div");
  const root = createRoot(host);
  act(() =>
    root.render(
      <DateTimeInput
        value=""
        suggestedDate="2026-11-01"
        min="2026-11-01T09:00"
        onChange={vi.fn()}
      />,
    ),
  );
  expect(host.querySelector<HTMLInputElement>('input[type="time"]')?.min).toBe("09:00");
  act(() => root.unmount());
});
