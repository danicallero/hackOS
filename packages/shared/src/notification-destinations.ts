/** What a notice points at. A push carries these and nothing else of its payload (H50, H51). */
const ID_FIELDS = [
  "announcementId",
  "applicationId",
  "challengeId",
  "entryId",
  "projectId",
  "requestId",
  "roomId",
] as const;

export type NotificationIds = Partial<Record<(typeof ID_FIELDS)[number], number>>;

type Fields = Record<string, unknown>;

const fieldsOf = (value: unknown): Fields =>
  value && typeof value === "object" ? (value as Fields) : {};

/** Reads an outbox payload, whose senders put ids beside `vars` or inside, and a push's flat data. */
export function notificationIds(payload: unknown): NotificationIds {
  const fields = fieldsOf(payload);
  const vars = fieldsOf(fields.vars);
  const ids: NotificationIds = {};
  for (const field of ID_FIELDS) {
    const id = fields[field] ?? vars[field];
    if (Number.isSafeInteger(id) && (id as number) > 0) ids[field] = id as number;
  }
  return ids;
}
