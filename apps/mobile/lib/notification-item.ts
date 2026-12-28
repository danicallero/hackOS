import { MASCOT_BACKGROUNDS, type MascotAvatar } from "@hackos/shared/mascot-avatars";
import type { Href } from "expo-router";
import type { SymbolName } from "@/lib/symbol-names";
import { isOperator } from "@/lib/tabs";
import type { FillToken } from "@/theme";

/** H50: one row of `GET /api/me/notifications`. */
export interface InboxItem {
  id: number;
  category: string;
  payload: unknown;
  status: string;
  sent_at: string | null;
  read_at: string | null;
  created_at: string;
  /** Who sent it; null when the event is speaking. */
  actor: { id: number; name: string; photoUrl: string | null } | null;
  about:
    | { kind: "company"; id: number; name: string; logoUrl: string | null }
    | { kind: "activity"; id: number; type: string | null; logoUrl: string | null }
    | null;
}

interface NotificationKind {
  symbol: SymbolName;
  fill: FillToken;
  /** How the mascot stands when there is nobody else to show, with its face clear of the badge. */
  pose: MascotAvatar;
  ground: string;
}

const [SKY, PEACH, LILAC, MINT, SAND, PINK] = MASCOT_BACKGROUNDS;

const APPLICATION: NotificationKind = {
  symbol: "doc.fill",
  fill: "neutralFill",
  pose: "emilia-center",
  ground: LILAC,
};

const MESSAGE: NotificationKind = {
  symbol: "bubble.left.fill",
  fill: "accentFill",
  pose: "emilia-left",
  ground: MINT,
};

const KINDS: Record<string, NotificationKind> = {
  announcements: {
    symbol: "megaphone.fill",
    fill: "warningFill",
    pose: "emilia-step-center",
    ground: SAND,
  },
  application: APPLICATION,
  challenge: {
    symbol: "trophy.fill",
    fill: "purpleFill",
    pose: "emilia-original",
    ground: PEACH,
  },
  helpdesk: {
    symbol: "lifepreserver.fill",
    fill: "destructiveFill",
    pose: "emilia-close",
    ground: PINK,
  },
  project: { symbol: "person.2.fill", fill: "purpleFill", pose: "emilia-left", ground: PINK },
  queue: {
    symbol: "door.left.hand.open",
    fill: "successFill",
    pose: "emilia-step-left",
    ground: MINT,
  },
  schedule: { symbol: "bell.fill", fill: "accentFill", pose: "emilia-original", ground: SKY },
};

/** `schedule:<id>` and `queue.staff` go under their first word. */
export function notificationKind({
  category,
  payload,
}: Pick<InboxItem, "category" | "payload">): NotificationKind {
  // The judges write to a team under the category of its calls, which cannot be switched off (H46).
  if (fieldsOf(payload).template === "queue.message") return MESSAGE;
  return KINDS[category.split(/[:.]/)[0] ?? ""] ?? APPLICATION;
}

function fieldsOf(payload: unknown) {
  return (payload && typeof payload === "object" ? payload : {}) as Record<string, unknown>;
}

function text(value: unknown) {
  return typeof value === "string" && value.trim() ? value : null;
}

export function notificationText(payload: unknown) {
  const fields = fieldsOf(payload);
  return { subject: text(fields.subject), body: text(fields.body) };
}

/** What the person has to find at a glance; the rest of a sentence is the same for everyone. */
const NAMES = [
  "applicationName",
  "challengeName",
  "eventName",
  "helperName",
  "inviterName",
  "meetingLocation",
  "projectName",
  "roomName",
  "senderName",
  "teamName",
  "topics",
];

/** The subject cut at the names in it. One with none, such as an announcement's title, is a name itself. */
export function subjectParts(payload: unknown, subject: string) {
  const vars = fieldsOf(fieldsOf(payload).vars);
  const names = NAMES.map((key) => text(vars[key]))
    .filter((name) => name !== null && subject.includes(name))
    // The longest first: a team called "Kelp" must not split "Kelp forest".
    .sort((a, b) => (b as string).length - (a as string).length) as string[];
  if (names.length === 0) return [{ text: subject, strong: true }];
  const parts: { text: string; strong: boolean }[] = [];
  let rest = subject;
  while (rest) {
    const at = Math.min(...names.map((name) => rest.indexOf(name)).filter((index) => index >= 0));
    if (!Number.isFinite(at)) return [...parts, { text: rest, strong: false }];
    const name = names.find((candidate) => rest.startsWith(candidate, at)) as string;
    if (at > 0) parts.push({ text: rest.slice(0, at), strong: false });
    parts.push({ text: name, strong: true });
    rest = rest.slice(at + name.length);
  }
  return parts;
}

/** Where a tap leads, or null for a message that is read right there. */
export function notificationHref(item: InboxItem, capabilities: string[]): Href | null {
  const { requestId, template } = fieldsOf(item.payload);
  if (item.category === "helpdesk")
    return Number.isSafeInteger(requestId) && Number(requestId) > 0
      ? { pathname: "/help-desk/request/[id]", params: { id: Number(requestId) } }
      : null;
  if (item.about?.kind === "activity")
    return { pathname: "/schedule/[id]", params: { id: item.about.id } };
  if (template === "project.invite") return "/queue/invites";
  if (item.category === "queue" && template !== "queue.message")
    return isOperator(capabilities) ? "/(tabs)/others/queue" : "/(tabs)/queue";
  return null;
}
