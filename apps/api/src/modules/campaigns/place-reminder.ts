import type { CampaignAudience } from "@hackos/shared/campaign-audience";
import type { CampaignEmail, CampaignEmailContent } from "@hackos/shared/campaigns";
import { formatInZone } from "@hackos/shared/event-time";
import { LANGS, type Language } from "@hackos/shared/locale";
import type { Queryable } from "../../db/pool.js";
import { readEventSettings } from "../../lib/event-info.js";
import { translateEmail } from "../../lib/i18n.js";

/** Whoever has a place thanks to an application, whether they agreed to promotional email or not. */
export const PLACE_REMINDER_AUDIENCE: CampaignAudience = {
  version: 1,
  include: [{ type: "place" }],
  exclude: [],
  purpose: "event",
};

/**
 * H15, #1420: what a reminder to give the place back says until somebody edits it. The link is not
 * here: every email about the event has it, and only for whoever has a place.
 */
export async function placeReminderEmail(db: Queryable): Promise<CampaignEmail> {
  const { name, event_starts_at: startsAt, timezone } = await readEventSettings(db, "viewed");
  const write = (language: Language): CampaignEmailContent => {
    const text = (key: string, vars: Record<string, string> = {}) =>
      translateEmail(`mail.placeReminder.${key}`, language, {
        eventName: name ?? "hackOS",
        ...vars,
      });
    const date = formatInZone(startsAt, timezone, language, { day: "numeric", month: "long" });
    return {
      subject: text("subject"),
      preheader: text("preheader"),
      format: "markdown",
      body: text("body", { when: date && text("when", { date }) }),
    };
  };
  return Object.fromEntries(LANGS.map((language) => [language, write(language)]));
}
