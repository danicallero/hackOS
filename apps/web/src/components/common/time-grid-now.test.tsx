import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TimeGrid, timeAxis } from "./time-grid";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

const hiddenHours = (minute: number, resource = "sat") => {
  const page = document.createElement("div");
  page.innerHTML = renderToStaticMarkup(
    <TimeGrid
      resources={[{ key: "sat", label: "Saturday" }]}
      axis={timeAxis([{ from: 9 * 60, to: 13 * 60 }], 60)}
      now={{ resource, minute, label: "now" }}
      renderResource={() => null}
    />,
  );
  return [...page.querySelectorAll("span.invisible")].map((label) => label.textContent);
};

describe("TimeGrid current time (H47)", () => {
  it("hides the hour its label would cover", () => {
    expect(hiddenHours(10 * 60 + 5)).toEqual(["10:00"]);
    expect(hiddenHours(11 * 60)).toEqual(["11:00"]);
  });

  it("keeps every hour when the label sits between two or the day is not shown", () => {
    expect(hiddenHours(10 * 60 + 35)).toEqual([]);
    expect(hiddenHours(10 * 60 + 5, "sun")).toEqual([]);
  });
});
