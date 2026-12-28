import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

vi.mock("@/hooks/use-now", () => ({ useNow: () => Date.parse("2027-02-20T12:00:00Z") }));

import { EventTimer } from "./timer";

async function text(endsAt: string, fixedCells = false) {
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<EventTimer endsAt={endsAt} fixedCells={fixedCells} />));
  const content = (container.querySelector(".sr-only") ?? container).textContent;
  act(() => root.unmount());
  return content;
}

it.each([
  false,
  true,
])("counts in days only above 48 hours, fixed cells %s (H41, H47)", async (fixedCells) => {
  expect(await text("2027-02-22T00:00:00Z", fixedCells)).toBe("36:00:00");
  expect(await text("2027-02-22T12:00:00Z", fixedCells)).toBe("48:00:00");
  expect(await text("2027-02-22T12:00:01Z", fixedCells)).toBe("2\u2009d 00:00:01");
  expect(await text("2027-02-25T13:02:03Z", fixedCells)).toBe("5\u2009d 01:02:03");
  expect(await text("2027-02-20T11:00:00Z", fixedCells)).toBe("00:00:00");
});
