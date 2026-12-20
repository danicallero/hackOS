import { getByRole, queryByRole } from "@testing-library/dom";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { IdleStage } from "./judging-stage";

const t = (key: string) => key;
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t }) }));

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function render(props: Partial<React.ComponentProps<typeof IdleStage>>) {
  act(() =>
    root.render(
      <IdleStage isPaused={false} isFinished={false} canViewResults={false} {...props} />,
    ),
  );
}

it("says the room is paused, with no second resume beside the header's (H35)", () => {
  render({ isPaused: true });
  expect(container.textContent).toContain("roomIsPaused");
  expect(queryByRole(container, "button")).toBeNull();
});

it("says nobody is in the room while it is active", () => {
  render({});
  expect(container.textContent).toContain("judgingNobodyInRoom");
});

it("ends the queue with the results, only for who can open them (H40)", () => {
  render({ isFinished: true });
  expect(container.textContent).toContain("noTeamsLeftToEvaluate");
  expect(queryByRole(container, "link")).toBeNull();
  render({ isFinished: true, canViewResults: true });
  expect(getByRole(container, "link").getAttribute("href")).toBe("/queue/reviews");
});
