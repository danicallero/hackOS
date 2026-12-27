import userEvent from "@testing-library/user-event";
import { act } from "react";

/** What the hint of an element says to whoever arrives with the mouse, `null` if it has none. */
export async function hintOf(element: Element) {
  const user = userEvent.setup({ pointerEventsCheck: 0 });
  await act(async () => user.hover(element));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 550)));
  const text = document.querySelector("[data-slot=tooltip-content] [role=tooltip]")?.textContent;
  await act(async () => user.unhover(element));
  return text ?? null;
}
