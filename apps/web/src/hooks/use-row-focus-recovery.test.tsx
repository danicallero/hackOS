import { act, useRef } from "react";
import { expect, it } from "vitest";
import { setupReactRoot } from "@/test/react-root";
import { useRowFocusRecovery } from "./use-row-focus-recovery";

const view = setupReactRoot();

function Days({ days }: { days: string[][] }) {
  const frame = useRef<HTMLDivElement>(null);
  useRowFocusRecovery(frame, days.flat(), true);
  return (
    <div ref={frame}>
      <ul data-rows="">
        {days.map((names, day) => [
          <li key={`day-${names.join()}`}>
            <button type="button">Day {day}</button>
          </li>,
          ...names.map((name) => (
            <li key={name} data-row="">
              <button type="button">{name}</button>
            </li>
          )),
        ])}
      </ul>
    </div>
  );
}

it("skips the headings a list puts between its rows (H55)", () => {
  act(() => view.root.render(<Days days={[["Welcome"], ["Lunch", "Closing"]]} />));
  const lunch = [...view.container.querySelectorAll("button")].find(
    (button) => button.textContent === "Lunch",
  );
  act(() => lunch?.focus());
  act(() => view.root.render(<Days days={[["Welcome"], ["Closing"]]} />));
  expect(document.activeElement?.textContent).toBe("Closing");
});
