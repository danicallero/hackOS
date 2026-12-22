import { getByRole, queryByRole } from "@testing-library/dom";
import { act } from "react";
import { expect, it, vi } from "vitest";
import { setupReactRoot } from "@/test/react-root";
import { IdleStage } from "./judging-stage";

const t = (key: string) => key;
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t }) }));

const dom = setupReactRoot();

function render(props: Partial<React.ComponentProps<typeof IdleStage>>) {
  act(() =>
    dom.root.render(
      <IdleStage isPaused={false} isFinished={false} canViewResults={false} {...props} />,
    ),
  );
}

it("says the room is paused, with no second resume beside the header's (H35)", () => {
  render({ isPaused: true });
  expect(dom.container.textContent).toContain("roomIsPaused");
  expect(queryByRole(dom.container, "button")).toBeNull();
});

it("says nobody is in the room while it is active", () => {
  render({});
  expect(dom.container.textContent).toContain("judgingNobodyInRoom");
});

it("ends the queue with the results, only for who can open them (H40)", () => {
  render({ isFinished: true });
  expect(dom.container.textContent).toContain("noTeamsLeftToEvaluate");
  expect(queryByRole(dom.container, "link")).toBeNull();
  render({ isFinished: true, canViewResults: true });
  expect(getByRole(dom.container, "link").getAttribute("href")).toBe("/projects");
});
