import { AUDIT_HISTORIES, type AuditHistoryKind } from "@hackos/shared/audit-about";
import { AUDIT_AREAS } from "@hackos/shared/audit-events";
import { PROMOTIONAL_CATEGORY } from "@hackos/shared/notification-channels";
import { z } from "zod";

export const notificationChannelSchema = z.enum(["in_app", "email", "push"]);

export const registerPushTokenBodySchema = z.object({
  token: z.string().min(1).max(500),
  platform: z.enum(["ios", "android"]).optional(),
});

export const localRemindersBodySchema = z.object({
  token: z.string().min(1).max(500),
  leadMinutes: z.number().int().min(1).max(1440),
  items: z
    .array(z.object({ id: z.number().int().positive(), startsAtMs: z.number().int().positive() }))
    .max(200),
});

export const preferenceItemSchema = z.object({
  category: z.string().min(1).max(100),
  channel: notificationChannelSchema,
  enabled: z.boolean(),
});

export const setPreferencesBodySchema = z.object({
  preferences: z.array(preferenceItemSchema).min(1),
});

/**
 * Empty when the person kept every default. Consent to promotional email is only asked for in the
 * settings, which is what its record says (H51, #1420).
 */
export const notificationOnboardingBodySchema = z.object({
  preferences: z
    .array(
      preferenceItemSchema.refine((item) => item.category !== PROMOTIONAL_CATEGORY, {
        message: "Promotional email is chosen in the notification settings",
        path: ["category"],
      }),
    )
    .max(20),
});

/** The email link's token. Longer than any token hackOS signs. */
const unsubscribeTokenSchema = z.string().min(1).max(100);

export const unsubscribeBodySchema = z.object({ token: unsubscribeTokenSchema });
export const unsubscribeParamsSchema = z.object({ token: unsubscribeTokenSchema });

/** RFC 8058 allows a url-encoded or a multipart body; this field and value are its only content. */
export const oneClickUnsubscribeBodySchema = z
  .string()
  .refine((body) => body.includes("List-Unsubscribe") && body.includes("One-Click"), {
    message: "Expected List-Unsubscribe=One-Click",
  });

export const inboxQuerySchema = z.object({
  unread: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});

export const notificationIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});

const announcementFieldsSchema = z.object({
  title: z.string().min(1).max(200),
  body: z.string().min(1),
  translations: z.object({
    es: z.object({ title: z.string().min(1).max(200), body: z.string().min(1) }).optional(),
    gl: z.object({ title: z.string().min(1).max(200), body: z.string().min(1) }).optional(),
    en: z.object({ title: z.string().min(1).max(200), body: z.string().min(1) }).optional(),
  }),
  notifyUsers: z.boolean(),
  screenPlacement: z.enum(["none", "embedded", "fullscreen"]),
  publishAt: z.iso.datetime({ offset: true }).nullable().optional(),
  expiresAt: z.iso.datetime({ offset: true }).nullable().optional(),
  roleIds: z.array(z.number().int().positive()).max(100),
  intoleranceIds: z.array(z.number().int().positive()).max(100),
  recipientUserIds: z.array(z.number().int().positive()),
  channels: z.array(notificationChannelSchema).min(1),
});
const announcementFields = announcementFieldsSchema.shape;

const targetingExclusivityRefine = (v: {
  roleIds?: number[];
  intoleranceIds?: number[];
  recipientUserIds?: number[];
}): boolean => !((v.roleIds?.length || v.intoleranceIds?.length) && v.recipientUserIds?.length);
const notifyOnlyNoExpiryRefine = (v: {
  screenPlacement?: "none" | "embedded" | "fullscreen";
  notifyUsers?: boolean;
  expiresAt?: string | null;
}): boolean => !(v.screenPlacement === "none" && v.notifyUsers && v.expiresAt);
const screenNoSpecificRecipientsRefine = (v: {
  screenPlacement?: "none" | "embedded" | "fullscreen";
  recipientUserIds?: number[];
}): boolean => !(v.screenPlacement && v.screenPlacement !== "none" && v.recipientUserIds?.length);

export const announcementBodySchema = announcementFieldsSchema
  .extend({
    translations: announcementFields.translations.default({}),
    notifyUsers: announcementFields.notifyUsers.default(false),
    screenPlacement: announcementFields.screenPlacement.default("none"),
    roleIds: announcementFields.roleIds.default([]),
    intoleranceIds: announcementFields.intoleranceIds.default([]),
    recipientUserIds: announcementFields.recipientUserIds.default([]),
    channels: announcementFields.channels.default(["in_app", "email", "push"]),
  })
  .strict()
  .refine(targetingExclusivityRefine, {
    message: "Choose either role/dietary targeting or specific recipients, not both",
    path: ["recipientUserIds"],
  })
  .refine(notifyOnlyNoExpiryRefine, {
    message: "A notify-only announcement (no screen placement) can't have an end date",
    path: ["expiresAt"],
  })
  .refine(screenNoSpecificRecipientsRefine, {
    message: "A screen-placed announcement can't be targeted to specific recipients",
    path: ["recipientUserIds"],
  });

/** H50: `.partial()` keeps `.default(...)`, so the defaults live only in the create schema. */
export const announcementUpdateBodySchema = announcementFieldsSchema
  .partial()
  .strict()
  .refine(targetingExclusivityRefine, {
    message: "Choose either role/dietary targeting or specific recipients, not both",
    path: ["recipientUserIds"],
  })
  .refine(notifyOnlyNoExpiryRefine, {
    message: "A notify-only announcement (no screen placement) can't have an end date",
    path: ["expiresAt"],
  })
  .refine(screenNoSpecificRecipientsRefine, {
    message: "A screen-placed announcement can't be targeted to specific recipients",
    path: ["recipientUserIds"],
  });

export const announcementIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});

export const announcementRecipientCandidatesQuerySchema = z.object({
  q: z.string().trim().min(2),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

const announcementLanguageSchema = z.enum(["es", "gl", "en"]);

export const announcementTranslateBodySchema = z.object({
  title: z.string().min(1).max(200),
  body: z.string().min(1),
  sourceLanguage: announcementLanguageSchema,
  targetLanguages: z.array(announcementLanguageSchema).min(1),
});

/** "role:3", or "settings" alone. */
const auditAboutSchema = z
  .string()
  .regex(/^(?:settings|[a-z]+:\d{1,9})$/)
  .transform((value, context): { kind: AuditHistoryKind; id: string | null } => {
    const [kind = "", id = null] = value.split(":");
    if (Object.hasOwn(AUDIT_HISTORIES, kind) && (kind === "settings") === (id === null))
      return { kind: kind as AuditHistoryKind, id };
    context.addIssue({ code: "custom", message: "Nothing with this name has a history" });
    return z.NEVER;
  });

const auditFilters = {
  about: auditAboutSchema.optional(),
  requestId: z.string().uuid().optional(),
  entityType: z.string().optional(),
  entityId: z.string().optional(),
  actorId: z.coerce.number().int().optional(),
  subjectUserId: z.coerce.number().int().optional(),
  userId: z.coerce.number().int().optional(),
  actorQuery: z.string().trim().max(200).optional(),
  search: z.string().trim().max(200).optional(),
  area: z.enum(AUDIT_AREAS).optional(),
  action: z.string().optional(),
  /** "role:assign_user,role:remove_user" */
  events: z
    .string()
    .max(4000)
    .transform((value) =>
      value.split(",").flatMap((pair) => {
        const [entityType, action] = pair.split(":");
        return entityType && action ? [{ entityType, action }] : [];
      }),
    )
    .optional(),
  dateFrom: z.iso.datetime({ offset: true }).optional(),
  dateTo: z.iso.datetime({ offset: true }).optional(),
  /** Permissions, exports, deletions and edition changes. */
  sensitive: z.stringbool().optional(),
};

export const auditQuerySchema = z.object({
  ...auditFilters,
  limit: z.coerce.number().int().min(1).max(200).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const auditExportSchema = z.object(auditFilters);

export const auditIdParamsSchema = z.object({
  id: z.coerce.number().int().positive(),
});
