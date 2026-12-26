import { getByRole } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ChallengeAlertDialog } from "./challenge-alert-dialog";

const post = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api", () => ({
  api: { post, get: vi.fn().mockResolvedValue({ available: false }) },
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/lib/i18n", () => ({
  useLocale: () => ({
    t: (key: string, params?: { language?: string }) =>
      params?.language ? `${key} ${params.language}` : key,
    language: "es",
  }),
}));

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
  for (const [field, text] of [
    ["title", "Room"],
    ["body", "Go to A2"],
  ]) {
    for (const language of ["englishTag", "spanishTag", "galicianTag"]) {
      const input = dialog.querySelector(`#alert-${field}`) as HTMLElement;
      const menu = input.parentElement?.querySelector("button") as HTMLElement;
      await act(async () => userEvent.click(menu));
      await act(async () =>
        userEvent.click(getByRole(document.body, "menuitemradio", { name: new RegExp(language) })),
      );
      await act(async () =>
        userEvent.type(dialog.querySelector(`#alert-${field}`) as Element, text),
      );
    }
  }
  await act(async () =>
    userEvent.click(getByRole(dialog, "button", { name: "sendChallengeAlert" })),
  );
  expect(post).toHaveBeenCalledTimes(1);
  expect(post.mock.calls[0][1]).toMatchObject({
    title: { en: "Room", es: "Room", gl: "Room" },
  });
  expect(outerSubmit).not.toHaveBeenCalled();
});
