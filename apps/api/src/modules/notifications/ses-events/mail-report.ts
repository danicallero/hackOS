import { z } from "zod";
import { SES_TRACKING_TAG } from "../channels/email-adapters/smtp.js";

/**
 * H52, #1420: the events of a configuration set, one per message and moment
 * (https://docs.aws.amazon.com/ses/latest/dg/event-publishing-retrieving-sns-contents.html). They
 * carry the address, the subject and the headers: nothing here may log or store them.
 */
const sesEventSchema = z.object({
  eventType: z.string(),
  mail: z.object({
    messageId: z.string().min(1).max(200),
    destination: z.array(z.string()).default([]),
    tags: z.record(z.string(), z.array(z.string())).default({}),
  }),
  bounce: z.object({ bounceType: z.string(), bounceSubType: z.string() }).optional(),
  complaint: z.object({ complaintFeedbackType: z.string().nullish() }).optional(),
});

type SesEvent = z.infer<typeof sesEventSchema>;

/** From the least to the most serious: a result only gives way to one further down. */
export const MAIL_RESULTS = [
  "delivered",
  "bounced_temporary",
  "bounced_permanent",
  "rejected",
  "complained",
] as const;

export type MailResult = (typeof MAIL_RESULTS)[number];

export interface MailReport {
  messageId: string;
  trackingKey: string | null;
  /** Only to compare it with the current address of an account. */
  address: string | null;
  result: MailResult;
}

function bounceResult({ bounce }: SesEvent): MailResult | null {
  // An out-of-office answer: the message did arrive.
  if (!bounce || bounce.bounceSubType === "AutoReply") return null;
  return bounce.bounceType === "Permanent" ? "bounced_permanent" : "bounced_temporary";
}

/** RFC 5965 reports that are not a person saying that the message is spam. */
const NOT_A_COMPLAINT = new Set<unknown>(["not-spam", "auth-failure"]);

function resultOf(event: SesEvent): MailResult | null {
  switch (event.eventType) {
    case "Delivery":
      return "delivered";
    case "Bounce":
      return bounceResult(event);
    case "Reject":
      return "rejected";
    case "Complaint":
      return NOT_A_COMPLAINT.has(event.complaint?.complaintFeedbackType) ? null : "complained";
    default:
      return null;
  }
}

function parseEvent(message: string): SesEvent | null {
  try {
    return sesEventSchema.safeParse(JSON.parse(message)).data ?? null;
  } catch {
    // SES publishes a plain sentence when the topic is connected.
    return null;
  }
}

/** Null for anything that says nothing new about where a message ended. */
export function readMailReport(message: string): MailReport | null {
  const event = parseEvent(message);
  const result = event && resultOf(event);
  if (!event || !result) return null;
  const { messageId, destination, tags } = event.mail;
  return {
    ...{ messageId, result },
    trackingKey: z.uuid().safeParse(tags[SES_TRACKING_TAG]?.[0]).data ?? null,
    address: destination.length === 1 ? (destination[0] ?? null) : null,
  };
}
