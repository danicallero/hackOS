import { act, useEffect, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { type MessageKey, translateMessage, useLocale } from "@/lib/i18n";
import type { PublicScheduleItem } from "@/lib/logistics";
import type { Language } from "@/lib/types";
import { setupScreen } from "@/test/screen";
import { ScheduleCreateModal } from "./schedule-calendar-controls";
import { ScheduleItemEditors } from "./schedule-item-editors";

// H50

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const { net, open, find, click, press, user, until } = setupScreen();

const es = (key: MessageKey, values?: Record<string, string>) =>
  translateMessage("es", key, values);

const item = (texts: Partial<PublicScheduleItem>) =>
  ({
    id: 4,
    title: "Opening ceremony",
    description: "Doors at ten",
    primaryLanguage: "es",
    titleI18n: {},
    descriptionI18n: {},
    location: "Patio",
    locationI18n: null,
    type: "talk",
    startsAt: "2026-10-11T10:00:00.000Z",
    endsAt: "2026-10-11T11:00:00.000Z",
    visibility: "hidden",
    publishAt: null,
    speakers: [],
    enterprises: [],
    ...texts,
  }) as unknown as PublicScheduleItem;

let show: (language: Language) => void;
/** The account stays in English; only the screen changes. */
function Screen({ edited }: { edited?: PublicScheduleItem }) {
  const { language, setLanguage } = useLocale();
  const [ready, setReady] = useState(false);
  show = setLanguage;
  useEffect(() => setReady(language === "es"), [language]);
  const [started, setStarted] = useState(false);
  useEffect(() => {
    if (ready) setStarted(true);
  }, [ready]);
  if (!started) return null;
  return edited ? (
    <ScheduleItemEditors
      editingItem={edited}
      setEditingItem={vi.fn()}
      duplicatingItem={null}
      setDuplicatingItem={vi.fn()}
      onSaved={vi.fn()}
    />
  ) : (
    <ScheduleCreateModal
      open
      range={{ startsAt: "2026-10-11T10:00:00.000Z", endsAt: "2026-10-11T11:00:00.000Z" }}
      onClose={vi.fn()}
      onCreated={vi.fn()}
    />
  );
}

async function openInSpanish(edited?: PublicScheduleItem) {
  net.reply("POST /api/schedule", { id: 9 });
  net.reply("PATCH /api/schedule/4", edited ?? {});
  await open(<Screen edited={edited} />, ["schedule:manage"]);
  await act(async () => show("es"));
  await titleField();
}

const titleField = () =>
  until(() => {
    const field = document.querySelector<HTMLTextAreaElement>("#schedule-title");
    if (!field) throw new Error("The form is not open");
    return field;
  });
const typeTitle = async (value: string) => {
  const field = await titleField();
  await act(async () => {
    await user.clear(field);
    await user.type(field, value);
  });
};
const chooseInMenu = async (role: string, name: string) => {
  await press(
    await until(() => {
      const trigger = document.querySelector('[aria-haspopup="menu"][data-slot="button"]');
      const button =
        trigger ??
        [...document.querySelectorAll("button")].find((candidate) =>
          /^(Writing language|Idioma de escritura): /.test(candidate.textContent ?? ""),
        );
      if (!button) throw new Error("No writing-language menu");
      return button;
    }),
  );
  await click(role, name);
};
const sent = async (route: string) =>
  until(() => {
    const body = net.requests(route)[0]?.body;
    if (!body) throw new Error(`Nothing sent to ${route}`);
    return body;
  });
const save = async () => press(await find("button", es("saveChanges")));

describe("with the account in one language and the screen in another", () => {
  it("creates the activity in the language on screen", async () => {
    await openInSpanish();
    await typeTitle("Apertura");
    await press(await find("button", es("newItem")));
    expect(await sent("POST /api/schedule")).toMatchObject({
      title: "Apertura",
      titleLanguage: "es",
    });
  });

  it("saves an edit in the language on screen", async () => {
    await openInSpanish(item({ title: "Opening", primaryLanguage: "en" }));
    await typeTitle("Apertura");
    await save();
    expect(await sent("PATCH /api/schedule/4")).toMatchObject({
      title: "Apertura",
      titleLanguage: "es",
      translations: { en: { title: "Opening", description: "Doors at ten" } },
    });
  });

  it("keeps the language of what was typed when the screen changes before saving", async () => {
    await openInSpanish(item({ title: "Apertura" }));
    await typeTitle("Inauguración");
    await act(async () => show("en"));
    expect((await titleField()).value).toBe("Inauguración");
    await press(await find("button", translateMessage("en", "saveChanges")));
    expect(await sent("PATCH /api/schedule/4")).toMatchObject({
      title: "Inauguración",
      titleLanguage: "es",
    });
  });
});

describe("a text filed under the wrong language", () => {
  it("moves to the language it is in and leaves the first one empty", async () => {
    await openInSpanish(item({ titleI18n: { gl: "Abertura" } }));
    await chooseInMenu("menuitem", es("textIsInLanguage", { language: "inglés" }));
    expect((await titleField()).value).toBe("Opening ceremony");
    await save();
    expect(await sent("PATCH /api/schedule/4")).toMatchObject({
      title: "Abertura",
      titleLanguage: "gl",
      translations: {
        en: { title: "Opening ceremony", description: "Doors at ten" },
        es: null,
      },
    });
  });

  it("offers a swap, not a move, where there is text already", async () => {
    await openInSpanish(item({ titleI18n: { en: "Ceremonia de apertura" } }));
    await chooseInMenu("menuitem", es("swapTextWithLanguage", { language: "inglés" }));
    await save();
    expect(await sent("PATCH /api/schedule/4")).toMatchObject({
      title: "Ceremonia de apertura",
      description: null,
      titleLanguage: "es",
      translations: { en: { title: "Opening ceremony", description: "Doors at ten" } },
    });
  });
});
