import { fireEvent, screen } from "@testing-library/react-native";
import { useState } from "react";
import { AvailabilityEditor } from "@/components/help-desk/availability-editor";
import { AvailabilityOverview } from "@/components/help-desk/availability-timeline";
import { setEventTimeZone } from "@/lib/event-time";
import type { AvailabilityInterval } from "@/lib/help-desk";
import { renderMobile } from "./render";

jest.mock("@/lib/api", () => ({ apiFetch: jest.fn() }));
jest.mock("@/lib/i18n", () => ({
  useLocale: () => ({ t: (key: string) => key, language: "en" }),
}));

// Friday 20:00 to Saturday 16:00 in Madrid.
const event = { startsAt: "2026-11-27T19:00:00.000Z", endsAt: "2026-11-28T15:00:00.000Z" };
// The same, open until Saturday's midnight.
const untilMidnight = { ...event, endsAt: "2026-11-28T23:00:00.000Z" };
const night = { startsAt: "2026-11-27T22:00:00.000Z", endsAt: "2026-11-28T01:00:00.000Z" };
const [friday, saturday] = ["Fri, Nov 27", "Sat, Nov 28"];

const changed = jest.fn();
function Editor({
  initial,
  window = event,
}: {
  initial: AvailabilityInterval[];
  window?: AvailabilityInterval;
}) {
  const [intervals, setIntervals] = useState(initial);
  return (
    <AvailabilityEditor
      intervals={intervals}
      window={window}
      onChange={(next) => {
        changed(next);
        setIntervals(next);
      }}
    />
  );
}
const lastChange = () => changed.mock.calls.at(-1)?.[0];
const tab = (day: string) => screen.getByRole("tab", { name: day });
const press = (name: string) => fireEvent.press(screen.getByRole("button", { name }));
const edge = (day: string, name: "helpStart" | "helpEnd") =>
  screen.getAllByLabelText(`${day}, ${name}`);
const move = (handle: ReturnType<typeof edge>[number], actionName: string) =>
  fireEvent(handle, "accessibilityAction", { nativeEvent: { actionName } });

const usual = { startsAt: "2026-11-28T07:00:00.000Z", endsAt: "2026-11-28T15:00:00.000Z" };

beforeEach(() => {
  setEventTimeZone("Europe/Madrid");
  changed.mockReset();
});

it("turns a day on with its usual hours, and off again (H62)", async () => {
  await renderMobile(<Editor initial={[]} />);
  await fireEvent.press(tab(saturday));
  expect(screen.getByLabelText(`${saturday}, helpDayNone`)).toBeTruthy();
  await press("helpDayYes");
  expect(lastChange()).toEqual([usual]);
  expect(screen.getByLabelText(`${saturday}, 08:00 AM – 04:00 PM`)).toBeTruthy();
  await press("helpDayNo");
  expect(lastChange()).toEqual([]);
});

it("gives back the hours of a day turned off by mistake (H62)", async () => {
  await renderMobile(<Editor initial={[night]} />);
  await press("helpDayNo");
  expect(lastChange()).toEqual([{ ...night, startsAt: "2026-11-27T23:00:00.000Z" }]);
  await press("helpDayYes");
  expect(lastChange()).toEqual([night]);
});

it("adds a stretch to a day, and removes the one beside its minus (H62)", async () => {
  await renderMobile(<Editor initial={[usual]} window={untilMidnight} />);
  await fireEvent.press(tab(saturday));
  await press("helpAddStretch");
  expect(lastChange()).toHaveLength(2);
  expect(edge(saturday, "helpStart")).toHaveLength(2);
  const removals = screen.getAllByRole("button", { name: /^helpRemoveStretch/ });
  expect(removals).toHaveLength(2);
  await fireEvent.press(removals[1]);
  expect(lastChange()).toEqual([usual]);
  // One stretch goes with the day.
  expect(screen.queryByRole("button", { name: /^helpRemoveStretch/ })).toBeNull();
});

it("moves an edge a quarter of an hour at a time for a screen reader (H62)", async () => {
  await renderMobile(<Editor initial={[usual]} window={untilMidnight} />);
  await fireEvent.press(tab(saturday));
  await move(edge(saturday, "helpEnd")[0], "increment");
  expect(lastChange()).toEqual([{ ...usual, endsAt: "2026-11-28T15:15:00.000Z" }]);
});

it("goes no earlier than the start of hacking, which the dial names (H62)", async () => {
  const opening = { startsAt: event.startsAt, endsAt: "2026-11-27T22:00:00.000Z" };
  await renderMobile(<Editor initial={[opening]} />);
  const [start] = edge(friday, "helpStart");
  expect(start).toHaveProp("accessibilityActions", [{ name: "increment" }]);
  await move(start, "decrement");
  expect(changed).not.toHaveBeenCalled();
  // Its place on the dial, and the reading in the middle.
  expect(screen.getAllByText("08:00 PM", { includeHiddenElements: true })).toHaveLength(2);
});

it("ends a day at 23:59, and reads the whole of it as one (H62)", async () => {
  const evening = { startsAt: "2026-11-27T23:15:00.000Z", endsAt: "2026-11-28T22:45:00.000Z" };
  await renderMobile(<Editor initial={[evening]} window={untilMidnight} />);
  await fireEvent.press(tab(saturday));
  await move(edge(saturday, "helpEnd")[0], "increment");
  expect(screen.getByLabelText(`${saturday}, 12:15 AM – 11:59 PM`)).toBeTruthy();
  expect(edge(saturday, "helpEnd")[0]).toHaveProp("accessibilityActions", [{ name: "decrement" }]);
  await move(edge(saturday, "helpStart")[0], "decrement");
  expect(screen.getByLabelText(`${saturday}, helpDayAll`)).toBeTruthy();
  expect(lastChange()).toEqual([
    { startsAt: "2026-11-27T23:00:00.000Z", endsAt: "2026-11-28T23:00:00.000Z" },
  ]);
});

describe("the plan others read (H62, H63)", () => {
  it("draws each day from midnight to midnight, a night on both, and marks now", async () => {
    await renderMobile(
      <AvailabilityOverview intervals={[night]} now={Date.parse("2026-11-27T21:00:00.000Z")} />,
    );
    expect(screen.getByText(friday)).toBeTruthy();
    // Unbroken, so a line never ends inside a stretch.
    expect(screen.getByText("11:00\u00a0PM\u00a0\u2060–\u2060\u00a011:59\u00a0PM")).toBeTruthy();
    expect(screen.getByText(saturday)).toBeTruthy();
    expect(screen.getByText("12:00\u00a0AM\u00a0\u2060–\u2060\u00a002:00\u00a0AM")).toBeTruthy();
    expect(screen.getAllByTestId("availability-now")).toHaveLength(1);
  });
});
