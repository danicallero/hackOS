import { getByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ChallengeAlertDialog } from "./challenge-alert-dialog";

const post = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({ api: { post } }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

function Alert() {
  const [open, setOpen] = useState(false);
  return (
    <ChallengeAlertDialog
      challengeId={7}
      canTargetParticipants={false}
      open={open}
      onOpenChange={setOpen}
    />
  );
}

let root: Root, container: HTMLDivElement;
beforeEach(() => {
  post.mockReset();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

it("opens and sends without submitting the challenge editor around it (H44)", async () => {
  post.mockResolvedValue({ recipients: 3 });
  const outerSubmit = vi.fn((event: React.FormEvent) => event.preventDefault());
  await act(async () =>
    root.render(
      <form onSubmit={outerSubmit}>
        <Alert />
      </form>,
    ),
  );
  await act(async () =>
    userEvent.click(getByRole(document.body, "button", { name: "sendChallengeAlert" })),
  );
  expect(outerSubmit).not.toHaveBeenCalled();
  const dialog = getByRole(document.body, "dialog");
  for (const language of ["en", "es", "gl"]) {
    await act(async () => {
      await userEvent.type(dialog.querySelector(`#alert-title-${language}`) as Element, "Room");
      await userEvent.type(dialog.querySelector(`#alert-body-${language}`) as Element, "Go to A2");
    });
  }
  await act(async () => userEvent.click(getByRole(document.body, "button", { name: "send" })));
  expect(post).toHaveBeenCalledTimes(1);
  expect(outerSubmit).not.toHaveBeenCalled();
});
