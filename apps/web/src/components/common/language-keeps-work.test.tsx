import { act, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { PreferencesTab } from "@/app/(app)/(home)/inbox/inbox-tabs";
import { WinnerPublication } from "@/app/(app)/challenges/[id]/winner-publication";
import { StatsVisibility } from "@/app/(app)/logistics/stats/stats-visibility";
import DuplicatePage from "@/app/(auth)/applications/duplicate/page";
import DeleteAccountPage from "@/app/(auth)/delete-account/page";
import { TrackTiming } from "@/components/projects/track-timing";
import { type MessageKey, translateMessage, useLocale } from "@/lib/i18n";
import type { Language } from "@/lib/types";
import { apiFailure } from "@/test/network";
import { pageText, setupScreen, text } from "@/test/screen";

// H50: a change of language rewrites the screen, never what the person left on it.

vi.mock("next/navigation", () => import("@/test/navigation-mock"));

const screen = setupScreen();
const { net } = screen;
const gl = (key: MessageKey) => translateMessage("gl", key);

let setLanguage: (language: Language) => void;
function Page({ children }: { children: ReactNode }) {
  setLanguage = useLocale().setLanguage;
  return children;
}
const open = (page: ReactNode) => screen.open(<Page>{page}</Page>);

/** Waits for the page to speak Galician and for anything it reads again to come back. */
async function switchToGalician(shown: MessageKey) {
  await act(async () => setLanguage("gl"));
  await screen.shows(gl(shown));
  await act(async () => new Promise((resolve) => setTimeout(resolve, 20)));
}

const field = (selector: string) => {
  const found = document.querySelector<HTMLInputElement>(selector);
  if (!found) throw new Error(`No ${selector}`);
  return found;
};

describe("a change of language (H50)", () => {
  it("keeps the times being written for a track", async () => {
    net.reply("GET /api/queue/challenges/3/timing", {
      targetSeconds: 300,
      preparationSeconds: 60,
      effectiveSeconds: 300,
      samples: 0,
    });
    await open(<TrackTiming challengeId={3} />);
    await screen.click("button", text("judgingTrackTiming"));
    await screen.type(text("presentationTime"), "9");

    await switchToGalician("judgingConfiguredTimes");
    const values = [...document.querySelectorAll("input")].map((input) => input.value);
    expect(values).toEqual(["9", "1"]);
  });

  it("keeps the publication date being chosen for the winners", async () => {
    net.reply("GET /api/challenges/3/winners/publication", { publishAt: null, publishedAt: null });
    await open(<WinnerPublication challengeId={3} />);
    await screen.until(() => expect(field("#winner-publication-date").disabled).toBe(false));
    await screen.press(field("#winner-publication-date"));
    await act(async () => screen.user.keyboard("11/10/2026{Tab}"));

    await switchToGalician("projectWinnersPrivate");
    await screen.click("button", gl("saveChanges"));
    await screen.until(() => expect(net.writes()).toHaveLength(1));
    const [[, body]] = net.writes() as [[string, { publishAt: string | null }]];
    expect(body.publishAt).toMatch(/^2026-10-1/);
  });

  it("keeps the account chosen between two applications", async () => {
    window.history.replaceState(null, "", "/applications/duplicate#token=merge-token-0123456789");
    net.reply("POST /api/applications/duplicate-merges/lookup", {
      status: "pending",
      kind: "remove",
      application_name: "Hackers",
      you: "a",
      kept: null,
      accounts: [
        { side: "a", email: "one@example.org" },
        { side: "b", email: "two@example.org" },
      ],
      template: [],
      sections: [],
      answers: {},
      submitted_at: null,
      expires_at: null,
    });
    await open(<DuplicatePage />);
    await screen.click("radio", "two@example.org");

    await switchToGalician("duplicateChoiceTitle");
    const second = (await screen.find("radio", "two@example.org")) as HTMLInputElement;
    expect(second.checked).toBe(true);
  });

  it("still says the account is deleted, without trying its used link again", async () => {
    const link = "/api/unverified-account-removal";
    window.history.replaceState(null, "", "/delete-account?token=removal-token-0123456789");
    net.reply(`GET ${link}`, { email: "one@example.org", passwordRequired: false });
    net.reply(`POST ${link}`, { deleted: true });
    await open(<DeleteAccountPage />);
    await screen.click("button", text("deleteAccount"));
    await screen.shows(text("accountDeleted"));

    net.reply(`GET ${link}`, () => apiFailure(404, "removal_link_invalid"));
    await switchToGalician("accountDeleted");
    await screen.shows(gl("accountDeleted"));
    expect(net.requests(`GET ${link}`)).toHaveLength(1);
  });

  it("leaves the roles open in who sees each statistic", async () => {
    net.reply("GET /api/statistics/access", {
      access: [{ scope_key: "application:1", panel_key: "overview", role_id: 4, state: "allow" }],
      roles: [{ id: 4, name: "Mentor", position: 3, general_state: "inherit" }],
      scopes: [{ key: "application:1", panelKeys: ["overview"] }],
    });
    await open(<StatsVisibility scopeKey="application:1" open onOpenChange={() => {}} />);
    await screen.click("button", /^Mentor/);
    await screen.find("radio", text("capabilityStateAllow"));

    await switchToGalician("statisticsInheritanceHint");
    expect(screen.has("radio", gl("capabilityStateAllow"))).toBe(true);
  });

  it("names the activities of the reminders in the new language", async () => {
    net.reply("GET /api/me/notification-preferences", {
      overrides: [{ category: "schedule:4", channel: "email", enabled: true }],
      mandatoryCategories: [],
      emailOptInCategories: [],
      channels: ["email"],
      hasPushDevice: false,
      onboardingRequired: false,
    });
    net.reply("GET /api/public/activities", {
      items: [
        {
          id: 4,
          title: "Opening ceremony",
          description: null,
          primaryLanguage: "en",
          titleI18n: { gl: "Cerimonia de apertura" },
          descriptionI18n: {},
          type: "talk",
          startsAt: "2026-10-11T10:00:00.000Z",
          endsAt: "2026-10-11T11:00:00.000Z",
        },
      ],
    });
    await open(<PreferencesTab />);
    await screen.shows("Opening ceremony");

    await act(async () => setLanguage("gl"));
    await screen.until(() => expect(pageText()).toContain("Cerimonia de apertura"));
  });
});
