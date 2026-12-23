import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { AnnouncementFormModal, EMPTY_ANNOUNCEMENT_FORM } from "./announcement-form";

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;

vi.mock("@/lib/i18n", async (importOriginal) => {
  const locale = { t: (key: string) => key, language: "es" };
  return { ...(await importOriginal<typeof import("@/lib/i18n")>()), useLocale: () => locale };
});
vi.mock("@/lib/notifications", () => ({
  notificationsApi: {
    translateAvailability: async () => ({ available: false }),
    targetingOptions: async () => ({ roles: [] }),
  },
}));
vi.mock("@/hooks/use-food-intolerances", () => ({
  getFoodIntolerances: async () => [],
  useFoodIntolerances: () => ({ intolerances: [] }),
}));

let root: Root;
beforeEach(() => {
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.innerHTML = "";
});

const save = () =>
  [...document.querySelectorAll("button")].find((button) => button.textContent === "save");

it("states the recipients and blocks saving without any destination (H50)", async () => {
  const onSubmit = vi.fn(async () => {});
  await act(async () =>
    root.render(
      <AnnouncementFormModal
        open
        onOpenChange={() => {}}
        title="New"
        initial={{ ...EMPTY_ANNOUNCEMENT_FORM, title: "Dinner", body: "Ready" }}
        submitLabel="save"
        onSubmit={onSubmit}
      />,
    ),
  );
  expect(document.body.textContent).toContain("announcementDestinations");

  await act(async () => document.getElementById("announcement-notify-users")?.click());

  await act(async () => save()?.click());
  expect(document.body.textContent).toContain("announcementNeedsDestination");
  expect(onSubmit).not.toHaveBeenCalled();
});
