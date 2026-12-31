/** What a notice points at. A push carries these and nothing else of its payload (H50, H51). */
const ID_FIELDS = [
  "announcementId",
  "applicationId",
  "campaignId",
  "challengeId",
  "deliveryId",
  "enterpriseId",
  "entryId",
  "projectId",
  "requestId",
  "roomId",
] as const;

export type NotificationIds = Partial<Record<(typeof ID_FIELDS)[number], number>>;

type Fields = Record<string, unknown>;

const fieldsOf = (value: unknown): Fields =>
  value && typeof value === "object" ? (value as Fields) : {};

const positiveInt = (value: unknown) =>
  Number.isSafeInteger(value) && (value as number) > 0 ? (value as number) : undefined;

/** Reads an outbox payload, whose senders put ids beside `vars` or inside, and a push's flat data. */
export function notificationIds(payload: unknown): NotificationIds {
  const fields = fieldsOf(payload);
  const vars = fieldsOf(fields.vars);
  const ids: NotificationIds = {};
  for (const field of ID_FIELDS) {
    const id = positiveInt(fields[field] ?? vars[field]);
    if (id) ids[field] = id;
  }
  return ids;
}

/** Null on a surface where the notice has no page of its own: it is read in the inbox. */
export interface NotificationDestination {
  mobile: ReturnType<typeof mobileRoute>;
  web: string | null;
}

function mobileRoute(category: string, template: unknown, ids: NotificationIds) {
  const activityId = positiveInt(Number(/^schedule:(\d+)$/.exec(category)?.[1]));
  if (activityId)
    return { pathname: "/schedule/[id]", params: { id: String(activityId) } } as const;
  if (template === "rsvp.reminder") return { pathname: "/others/rsvps" } as const;
  switch (category) {
    case "queue":
      return { pathname: "/(tabs)/queue" } as const;
    case "queue.staff":
      return ids.entryId && ids.roomId
        ? ({
            pathname: "/(tabs)/others/team/[entryId]",
            params: { entryId: String(ids.entryId), roomId: String(ids.roomId) },
          } as const)
        : null;
    case "application":
      return ids.applicationId
        ? ({
            pathname: "/others/my-applications/[id]",
            params: { id: String(ids.applicationId) },
          } as const)
        : ({ pathname: "/others/my-applications" } as const);
    case "project":
      return { pathname: "/queue/invites" } as const;
    case "helpdesk":
      return ids.requestId
        ? ({
            pathname: "/help-desk/request/[id]",
            params: { id: String(ids.requestId) },
          } as const)
        : null;
    case "challenge":
      return ids.challengeId
        ? ({
            pathname: "/projects/challenge",
            params: { challengeId: String(ids.challengeId) },
          } as const)
        : null;
    default:
      return null;
  }
}

/** #2207: a post that a company has to approve, open in its portal. */
export const companyPostHref = (enterpriseId: number, deliveryId: number) =>
  `/sponsor-logistics?tab=company&company=${enterpriseId}&post=${deliveryId}`;

function webRoute(category: string, template: unknown, ids: NotificationIds): string | null {
  if (template === "rsvp.reminder") return "/settings/profile?tab=attendance";
  if (/^schedule:\d+$/.test(category)) return "/timetable";
  if (template === "campaign.reviewRequested") {
    return ids.enterpriseId && ids.deliveryId
      ? companyPostHref(ids.enterpriseId, ids.deliveryId)
      : null;
  }
  switch (category) {
    case "queue":
      return ids.projectId ? `/my-project/${ids.projectId}` : "/my-project";
    case "project":
      return "/my-project";
    case "helpdesk":
      return ids.requestId ? `/help-desk/requests/${ids.requestId}` : null;
    case "challenge":
      return ids.challengeId ? `/challenge/${ids.challengeId}` : null;
    case "campaigns":
      return ids.campaignId && ids.deliveryId
        ? `/campaigns/${ids.campaignId}/deliveries/${ids.deliveryId}`
        : null;
    case "application":
      return ids.applicationId ? `/my-applications/${ids.applicationId}` : "/my-applications";
    default:
      return null;
  }
}

/** H50, H51: the one map from a notice to its page, for both inboxes and for the tap on a push. */
export function notificationDestination({
  category,
  payload,
}: {
  category: string;
  payload: unknown;
}): NotificationDestination {
  const { template } = fieldsOf(payload);
  const ids = notificationIds(payload);
  return {
    mobile: mobileRoute(category, template, ids),
    web: webRoute(category, template, ids),
  };
}
