import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ language: "en", t: (key: string) => key }) }));
vi.mock("@/hooks/use-now", () => ({ useNow: () => Date.parse("2027-02-20T12:00:00Z") }));

import { EventCountdown } from "./timer";

const HOUR = 3_600_000;

async function text(phase: React.ComponentProps<typeof EventCountdown>["phase"]) {
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<EventCountdown phase={phase} />));
  for (const cell of container.querySelectorAll("[aria-hidden]")) cell.remove();
  const content = container.textContent;
  act(() => root.unmount());
  return content;
}

it("counts in hours through the event and in days when it is far away (H47)", async () => {
  expect(await text({ kind: "hacking-frozen", label: "", ms: 36 * HOUR })).toBe(
    "36 countdownHours00 countdownMinutes00 countdownSeconds",
  );
  expect(await text({ kind: "hacking-starts-in", label: "", target: "2027-02-25T13:02:03Z" })).toBe(
    "05 countdownDays01 countdownHours02 countdownMinutes03 countdownSeconds",
  );
  expect(await text({ kind: "hacking-remaining", label: "", target: "2027-02-20T11:00:00Z" })).toBe(
    "00 countdownHours00 countdownMinutes00 countdownSeconds",
  );
});
