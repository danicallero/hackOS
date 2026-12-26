import { describe, expect, it, vi } from "vitest";
import { LanguageSelect } from "@/components/common/language-select";
import { languageName, translateMessage } from "@/lib/i18n";
import type { Language } from "@/lib/types";
import { apiFailure, json } from "@/test/network";
import { setupScreen } from "@/test/screen";

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();
const { net } = screen;

const shown = (language: Language) =>
  screen.until(() => expect(document.documentElement.lang).toBe(language));

async function choose(language: Language) {
  const current = document.documentElement.lang.toUpperCase();
  await screen.click("button", new RegExp(`: ${current}$`));
  await screen.click("menuitemradio", languageName(language));
  await shown(language);
  await screen.until(() => expect(document.querySelector('[role="menu"]')).toBeNull());
}

/** An account that remembers what it is sent, and answers when told to. */
function account() {
  const stored = { language: "en" };
  const answers: Array<() => void> = [];
  const hold = { on: false };
  return {
    stored,
    hold,
    release: () => {
      for (const answer of answers.splice(0)) answer();
    },
    connect() {
      net.reply("GET /api/me", () =>
        json({ id: 1, capabilities: [], hasEventAccess: true, ...stored }),
      );
      net.reply("PATCH /api/me", async ({ body }: { body: { language: string } }) => {
        if (hold.on) await new Promise<void>((resolve) => answers.push(resolve));
        stored.language = body.language;
        return json({});
      });
    },
  };
}

describe("choosing a language (H7, H50)", () => {
  it("saves it to the account, which decides the language on the next load", async () => {
    await screen.open(<LanguageSelect />);
    const { stored, connect } = account();
    connect();

    await choose("gl");
    await screen.until(() => expect(net.writes()).toEqual([["PATCH /api/me", { language: "gl" }]]));
    await screen.until(() => expect(net.requests("GET /api/me")).toHaveLength(2));
    expect(stored.language).toBe("gl");
    expect(document.documentElement.lang).toBe("gl");
    expect(document.cookie).toContain("hackos-language=gl");
  });

  it("ends on the last one picked, however slow the first save is", async () => {
    await screen.open(<LanguageSelect />);
    const { stored, hold, release, connect } = account();
    connect();
    hold.on = true;

    await choose("gl");
    await choose("es");
    await choose("gl");
    await choose("es");
    hold.on = false;
    release();

    await screen.until(() => expect(stored.language).toBe("es"));
    await screen.until(() => expect(net.requests("GET /api/me")).toHaveLength(2));
    await shown("es");
    expect(net.writes()).toEqual([
      ["PATCH /api/me", { language: "gl" }],
      ["PATCH /api/me", { language: "es" }],
    ]);
  });

  it("keeps the page in the language picked and says when it was not saved", async () => {
    await screen.open(<LanguageSelect />);
    net.reply("PATCH /api/me", () => apiFailure(500, "internal"));

    await choose("es");
    await screen.until(() =>
      expect(document.querySelector("[data-sileo-viewport]")?.textContent).toContain(
        translateMessage("es", "language"),
      ),
    );
    expect(document.documentElement.lang).toBe("es");
  });

  it("stays in the browser when nobody is signed in", async () => {
    await screen.open(<LanguageSelect />, [], null);

    await choose("gl");
    expect(document.cookie).toContain("hackos-language=gl");
    expect(net.writes()).toEqual([]);
  });
});
