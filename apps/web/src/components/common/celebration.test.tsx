import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

vi.mock("@/components/common/empty-art", () => ({ EmptyArt: () => <svg data-art="" /> }));
vi.mock("@/components/common/confetti", () => ({ ConfettiBurst: () => null }));

import { Celebration } from "./celebration";

it("leaves when its own animation ends, not when the drawing's does (H20)", async () => {
  const root = createRoot(document.createElement("div"));
  const onDone = vi.fn();
  await act(async () => root.render(<Celebration title="Done" onDone={onDone} />));
  const overlay = document.querySelector('[role="status"]');
  expect(overlay?.textContent).toBe("Done");

  const ended = () => new Event("animationend", { bubbles: true });
  await act(async () => overlay?.querySelector("[data-art]")?.dispatchEvent(ended()));
  expect(onDone).not.toHaveBeenCalled();
  await act(async () => overlay?.dispatchEvent(ended()));
  expect(onDone).toHaveBeenCalledOnce();
  await act(async () => root.unmount());
});
