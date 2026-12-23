import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

vi.mock("@/hooks/use-now", () => ({ useNow: () => Date.parse("2027-02-20T12:00:00Z") }));

import { EventTimer } from "./timer";

async function text(endsAt: string) {
  const container = document.createElement("div");
  const root = createRoot(container);
  await act(async () => root.render(<EventTimer endsAt={endsAt} />));
  const content = container.textContent;
  act(() => root.unmount());
  return content;
}

it("counts in hours through the event and in days when it is far away (H47)", async () => {
  expect(await text("2027-02-22T00:00:00Z")).toBe("36:00:00");
  expect(await text("2027-02-25T13:02:03Z")).toBe("5d 01:02:03");
  expect(await text("2027-02-20T11:00:00Z")).toBe("00:00:00");
});
