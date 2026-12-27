import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnnouncementInput } from "@/lib/notifications";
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
const translations = vi.hoisted(() => ({ available: false }));
vi.mock("@/hooks/use-translation-available", () => ({
  useTranslationAvailable: () => translations.available,
}));
vi.mock("@/lib/translations", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/translations")>()),
  recordReviewed: async () => ({ recorded: 1 }),
  translationsApi: {
    suggest: async (texts: { key: string }[]) => ({
      texts: texts.map(({ key }) => ({
        key,
        source: "es",
        missing: ["gl", "en"],
        outdated: [],
        suggestions: { gl: `${key} gl`, en: `${key} en` },
      })),
    }),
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

describe("translations before publishing (H50, #2094)", () => {
  const onSubmit = vi.fn(async (_values: AnnouncementInput) => {});
  const button = (label: string) =>
    [...document.querySelectorAll("button")].find((item) => item.textContent === label);
  const press = (label: string) => act(async () => button(label)?.click());
  const initial = {
    ...EMPTY_ANNOUNCEMENT_FORM,
    title: "Cena",
    body: "Lista",
    translations: {
      ...EMPTY_ANNOUNCEMENT_FORM.translations,
      es: { title: "Cena", body: "Lista" },
    },
  };

  async function write(suffix: string) {
    onSubmit.mockClear();
    translations.available = true;
    await act(async () =>
      root.render(
        <AnnouncementFormModal
          open
          onOpenChange={() => {}}
          title="New"
          initial={initial}
          submitLabel="save"
          onSubmit={onSubmit}
        />,
      ),
    );
    const title = document.getElementById("announcement-title") as HTMLTextAreaElement;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(
        title,
        `Cena${suffix}`,
      );
      title.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press("save");
  }

  it("sends it once, with the approved translations", async () => {
    await write("!");
    expect(onSubmit).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("unsavedMissingTranslations");
    await press("saveWithTranslations");
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0].translations).toEqual({
      es: { title: "Cena!", body: "Lista" },
      gl: { title: "title gl", body: "body gl" },
      en: { title: "title en", body: "body en" },
    });
  });

  it("sends it as written when nobody wants them", async () => {
    await write("!");
    await press("saveWithoutTranslating");
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]?.[0].translations).toEqual({
      es: { title: "Cena!", body: "Lista" },
    });
  });

  it("does not ask when the texts did not change", async () => {
    await write("");
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});
