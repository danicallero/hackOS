import { formatInZone } from "@hackos/shared/event-time";
import type { Language } from "@hackos/shared/locale";
import { resolveRoom } from "@hackos/shared/localized-text";
import {
  compareQueueEntries,
  formatEtaLine,
  hiddenPlacesText,
  QUEUE_CARD_STEPS,
  QUEUE_STEP_NAME,
  type QueueEntry,
  type QueueStep,
  queueStepOf,
  withReadAt,
} from "@hackos/shared/queue-ladder";
import { pool } from "../../../db/pool.js";
import { getEventTimezone } from "../../../lib/event-info.js";
import { translateCommon } from "../../../lib/i18n.js";
import { myQueueStatus } from "../../queue/reads.js";
import { fitLines, plain, shown, textIn } from "./messages.js";

/** https://docs.discord.com/developers/resources/message#embed-object-embed-limits */
const FIELDS = 25;

const GUIDANCE: Partial<Record<QueueStep, string>> = {
  getReady: "queueStepGetReadyHint",
  goToDoor: "queueActionGoToDoor",
  enterNow: "queueActionEnter",
};

/** H38: the same steps, waits and rooms as the web and the app. */
export async function queueAnswer(userId: number, language: Language) {
  const say = textIn(language);
  const t = translateCommon(language);
  const [entries, timeZone] = await Promise.all([myQueueStatus(userId), getEventTimezone(pool)]);
  const clock = (at: number | string) =>
    formatInZone(at, timeZone, language, {
      ...{ hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
    });
  const day = (at: string) =>
    formatInZone(at, timeZone, language, { weekday: "long", day: "numeric" });
  const turns = withReadAt(entries)
    .map((entry) => ({ entry, step: queueStepOf(entry) }))
    .sort(compareQueueEntries);
  const hasSeveralProjects = new Set(entries.map(({ repoId }) => repoId)).size > 1;

  const waiting = (entry: QueueEntry) => {
    if (entry.hidden) return [hiddenPlacesText(entry.hidden, t, { clock, day })];
    const rooms = entry.rooms.map((room) => plain(resolveRoom(room, language).name)).join(", ");
    return [
      entry.position !== null && `${t("queuePositionLabel")} ${entry.position}`,
      formatEtaLine(entry, { now: Date.now(), clock }, t),
      rooms && t(entry.rooms.length === 1 ? "queuePresentInOne" : "queuePresentInMany", { rooms }),
    ];
  };
  const inRoom = ({ room }: QueueEntry) => {
    if (!room) return [];
    const { name, location } = resolveRoom(room, language);
    return [[name, location].flatMap((text) => (text ? [plain(text)] : [])).join(", ")];
  };
  const fields = turns.slice(0, FIELDS).map(({ entry, step }) => {
    const guidance = GUIDANCE[step];
    const lines = [
      `**${t(QUEUE_STEP_NAME[step])}**`,
      ...(QUEUE_CARD_STEPS.includes(step) ? inRoom(entry) : step === "done" ? [] : waiting(entry)),
      guidance && t(guidance),
    ];
    return {
      name: hasSeveralProjects
        ? `${entry.challengeTitle} (${entry.repoName})`
        : entry.challengeTitle,
      value: fitLines(lines.filter((line) => typeof line === "string")),
    };
  });
  return shown({
    title: say("queueTitle"),
    ...(fields.length === 0 && { description: say("queueNothing") }),
    fields,
    ...(fields.length > 0 && { link: { label: say("openProject"), path: "/my-project" } }),
  });
}
