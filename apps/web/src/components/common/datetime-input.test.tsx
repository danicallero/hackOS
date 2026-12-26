import { getByRole, queryByRole, screen, within } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DateTimeInput } from "./datetime-input";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));
vi.mock("@/lib/event-time", async (original) => ({
  ...(await original<typeof import("@/lib/event-time")>()),
  useEventZoneHint: () => "UTC",
}));
(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

let host: HTMLDivElement;
let root: Root;
const change = vi.fn();
const submit = vi.fn();
const user = userEvent.setup();

beforeEach(() => {
  vi.clearAllMocks();
  Element.prototype.scrollIntoView ??= () => {};
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

function Form({
  initial,
  ...props
}: { initial: string } & Partial<React.ComponentProps<typeof DateTimeInput>>) {
  const [value, setValue] = useState(initial);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        submit(value);
      }}
    >
      <label htmlFor="start">Starts</label>
      <DateTimeInput
        id="start"
        {...props}
        value={value}
        onChange={(next) => {
          change(next);
          setValue(next);
        }}
      />
      <button type="submit">Save</button>
    </form>
  );
}
const render = (initial: string, props?: Partial<React.ComponentProps<typeof DateTimeInput>>) =>
  act(async () => root.render(<Form initial={initial} {...props} />));
const part = (name: "date" | "time") =>
  host.querySelector<HTMLInputElement>(`input[data-part=${name}]`)!;
const type = async (name: "date" | "time", text: string) => {
  await act(async () => user.clear(part(name)));
  if (text) await act(async () => user.type(part(name), text));
};
const press = (key: string) => act(async () => user.keyboard(key));
const click = (element: Element) => act(async () => user.click(element));

describe("DateTimeInput (H45, H47)", () => {
  it("reads like the rest of the page, whatever the browser's own format", async () => {
    await render("2026-12-23T12:30");
    expect(part("date").value).toBe("23 Dec 2026");
    expect(part("time").value).toBe("12:30");
  });

  it("clears by keyboard and names both parts' errors", async () => {
    await render("2026-11-01T12:00", { "aria-invalid": true, "aria-describedby": "start-error" });
    expect(part("time").getAttribute("aria-invalid")).toBe("true");
    expect(part("time").getAttribute("aria-describedby")).toBe("start-error start-zone");
    expect(host.querySelector("#start-zone")?.textContent).toBe("UTC");
    act(() => getByRole(host, "button", { name: "clearDate" }).focus());
    await press("{Enter}");
    expect(change).toHaveBeenLastCalledWith("");
    expect(document.activeElement).toBe(part("date"));
  });

  it("takes a typed date and time, and writes them in full on leaving", async () => {
    await render("");
    await type("date", "5/3/27");
    await press("{Tab}");
    expect(part("date").value).toBe("5 Mar 2027");
    await type("time", "930");
    await press("{Tab}");
    expect(change).toHaveBeenLastCalledWith("2027-03-05T09:30");
    expect(part("time").value).toBe("09:30");
  });

  it("does not store half a year while it is typed", async () => {
    await render("2026-12-23T12:30");
    await type("date", "24/12/2027");
    expect(change.mock.calls).toEqual([["2027-12-24T12:30"]]);
  });

  it("submits a short form with one Enter", async () => {
    await render("2026-12-23T12:30");
    await type("time", "9");
    expect(change).not.toHaveBeenCalled();
    await press("{Enter}");
    expect(submit.mock.calls).toEqual([["2026-12-23T09:00"]]);
  });

  it("keeps a text it cannot read and does not submit the old value under it", async () => {
    await render("2026-12-23T12:30");
    await type("date", "12/24/2026");
    await click(getByRole(host, "button", { name: "Save" }));
    expect(getByRole(host, "alert").textContent).toBe("dateInvalid");
    expect(part("date").value).toBe("12/24/2026");
    expect(submit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(part("date"));
    await type("date", "24/12/2026");
    await click(getByRole(host, "button", { name: "Save" }));
    expect(submit).toHaveBeenCalledWith("2026-12-24T12:30");
  });

  it("does not lose the date when only the time is emptied", async () => {
    await render("2026-12-23T12:30");
    await type("time", "");
    await press("{Tab}");
    expect(getByRole(host, "alert").textContent).toBe("timeOfDayInvalid");
    expect(change).not.toHaveBeenCalled();
    expect(part("date").value).toBe("23 Dec 2026");
  });

  it("empties with the date", async () => {
    await render("2026-12-23T12:30");
    await type("date", "");
    await press("{Tab}");
    expect(change).toHaveBeenLastCalledWith("");
  });

  it("moves through the calendar by keyboard and gives the focus back", async () => {
    await render("2026-12-23", { type: "date" });
    act(() => part("date").focus());
    await press("{Alt>}{ArrowDown}{/Alt}");
    const calendar = within(screen.getByRole("dialog", { name: "chooseDate" }));
    const focused = () => document.activeElement?.getAttribute("data-day");
    expect(focused()).toBe("2026-12-23");
    await press("{ArrowDown}");
    expect(focused()).toBe("2026-12-30");
    await press("{PageDown}{Home}");
    expect(focused()).toBe("2027-01-25");
    expect(calendar.getAllByRole("grid")).toHaveLength(1);
    await press("{Enter}");
    expect(change).toHaveBeenLastCalledWith("2027-01-25");
    expect(queryByRole(document.body, "dialog")).toBeNull();
    expect(document.activeElement).toBe(part("date"));
  });

  it("offers no day or time outside its range", async () => {
    await render("", { suggestedDate: "2026-11-01", min: "2026-11-01T09:00" });
    await click(getByRole(host, "button", { name: "chooseDateAndTime" }));
    const day = document.querySelector('[data-day="2026-10-31"]')!;
    const time = document.querySelector('[data-time="08:30"]')!;
    expect(day.getAttribute("aria-disabled")).toBe("true");
    expect(time.getAttribute("aria-disabled")).toBe("true");
    await click(day);
    await click(time);
    expect(change).not.toHaveBeenCalled();
    await click(document.querySelector('[data-time="09:00"]')!);
    expect(change).toHaveBeenCalledWith("2026-11-01T09:00");
  });
});
