import type { TranslateRequest } from "@hackos/shared/translation";
import { act, useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PublicScheduleItem } from "@/lib/logistics";
import { apiFailure, json, type SentRequest } from "@/test/network";
import { setupScreen, text } from "@/test/screen";
import { useSavedTranslationReview } from "./saved-translation-review";
import { ScheduleItemEditors } from "./schedule-item-editors";

// H50, #2089

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const { net, open, find, click, press, user, until, has, shows } = setupScreen();

const item = {
  id: 4,
  title: "Apertura",
  description: null,
  primaryLanguage: "es",
  titleI18n: { gl: "Abertura" },
  descriptionI18n: {},
  location: "Sala",
  locationI18n: { es: "Sala", gl: "Sala", en: "" },
  type: "talk",
  startsAt: "2026-10-11T10:00:00.000Z",
  endsAt: "2026-10-11T11:00:00.000Z",
  visibility: "hidden",
  publishAt: null,
  speakers: [],
  enterprises: [],
} as unknown as PublicScheduleItem;

const english: Record<string, string> = { title: "Opening", location: "Room" };
const translated = (request: SentRequest) =>
  json({
    texts: (request.body as TranslateRequest).texts.map(({ key }) => ({
      key,
      source: "es",
      missing: ["en"],
      outdated: [],
      suggestions: { en: english[key] },
    })),
  });

let reload: ReturnType<typeof vi.fn<() => void>>;
let edit: () => void;
function Screen() {
  const [editing, setEditing] = useState<PublicScheduleItem | null>(null);
  const translations = useSavedTranslationReview(reload);
  edit = () => setEditing(item);
  return (
    <>
      <ScheduleItemEditors
        editingItem={editing}
        setEditingItem={setEditing}
        duplicatingItem={null}
        setDuplicatingItem={vi.fn()}
        onSaved={reload}
        offerTranslations={translations.offer}
      />
      {translations.panel}
    </>
  );
}

const field = (name: string) => find("textbox", name) as Promise<HTMLTextAreaElement>;
const isOpen = () => has("button", text("saveTranslations"));
async function save(saved: Partial<PublicScheduleItem> = {}) {
  net.reply("PATCH /api/schedule/4", { ...item, ...saved });
  const before = net.requests("PATCH /api/schedule/4").length;
  await act(async () => edit());
  await click("button", text("saveChanges"));
  await until(() => {
    if (net.requests("PATCH /api/schedule/4").length === before) throw new Error("Not saved");
  });
}

beforeEach(async () => {
  reload = vi.fn<() => void>();
  net.reply("GET /api/translations/availability", { available: true });
  net.reply("POST /api/translations/suggest", translated);
  net.reply("POST /api/translations/approve", { approved: 2 });
  await open(<Screen />, ["schedule:manage"]);
  await until(() => {
    if (net.requests("GET /api/translations/availability").length === 0) throw new Error("Waiting");
  });
});

describe("review after saving an activity", () => {
  it("saves every missing text with one approval", async () => {
    await save();
    const place = await field("Location (English)");
    await act(async () => {
      await user.clear(place);
      await user.type(place, "Main room");
    });
    await click("button", text("saveTranslations"));
    await until(() => {
      if (isOpen()) throw new Error("Still open");
    });
    const change = { source: "es", target: "en", previousText: "" };
    expect(net.requests("POST /api/translations/approve").map(({ body }) => body)).toEqual([
      {
        type: "schedule",
        id: "4",
        changes: [
          { ...change, field: "title", sourceText: "Apertura", targetText: "Opening" },
          { ...change, field: "location", sourceText: "Sala", targetText: "Main room" },
        ],
      },
    ]);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("leaves them for later, and asks again only once they change", async () => {
    await save();
    await click("button", text("later"));
    expect(net.requests("POST /api/translations/approve")).toEqual([]);
    const asked = net.requests("POST /api/translations/suggest").length;
    await save();
    expect(net.requests("POST /api/translations/suggest")).toHaveLength(asked);

    await save({ title: "Inauguración" });
    await field("Title (English)");
    expect(net.requests("POST /api/translations/suggest").length).toBeGreaterThan(asked);
  });

  it("never replaces a written translation with the rest", async () => {
    net.reply("POST /api/translations/suggest", (request: SentRequest) => {
      const [asked] = (request.body as TranslateRequest).texts;
      if (asked?.key !== "title") return translated(request);
      return json({
        texts: [
          {
            key: "title",
            source: "es",
            missing: ["en"],
            outdated: ["gl"],
            suggestions: { en: "Opening", gl: "Inauguración" },
          },
        ],
      });
    });
    await save();
    expect((await field("Title (Galician)")).value).toBe("Inauguración");
    await shows("Abertura");
    await shows(text("translationOutdated"));
    await click("button", text("saveTranslations"));
    const [request] = await until(() => {
      const requests = net.requests("POST /api/translations/approve");
      if (requests.length === 0) throw new Error("Not approved");
      return requests;
    });
    const { changes } = request?.body as { changes: { target: string }[] };
    expect(changes.map((change) => change.target)).toEqual(["en", "en"]);
  });

  it("keeps what was translated when a text fails, and retries only that one", async () => {
    net.reply("POST /api/translations/suggest", (request: SentRequest) =>
      (request.body as TranslateRequest).texts[0]?.key === "location"
        ? apiFailure(503, "translation_unavailable")
        : translated(request),
    );
    await save();
    expect((await field("Title (English)")).value).toBe("Opening");
    expect(has("textbox", "Location (English)")).toBe(false);
    net.reply("POST /api/translations/suggest", translated);
    const asked = net.requests("POST /api/translations/suggest").length;
    await press(await find("button", text("retry")));
    expect((await field("Location (English)")).value).toBe("Room");
    expect(net.requests("POST /api/translations/suggest")).toHaveLength(asked + 1);
  });
});
