import { verify, X509Certificate } from "node:crypto";
import { z } from "zod";
import { config } from "../../../config.js";
import { consumeRateLimit } from "../../../lib/rate-limit.js";
import {
  BadRequestError,
  ServiceUnavailableError,
  UnauthorizedError,
} from "../../../runtime/errors.js";

/**
 * H52, #1420: Amazon SNS signs each message with a certificate it publishes
 * (https://docs.aws.amazon.com/sns/latest/dg/sns-verify-signature-of-message-verify-message-signature.html).
 * The address of that certificate comes in the message, so it is only opened when it is the one of
 * SNS in the region of the configured topic.
 */
const signed = {
  Message: z.string(),
  MessageId: z.string(),
  Timestamp: z.string(),
  TopicArn: z.string(),
  // The other version signs with SHA-1.
  SignatureVersion: z.literal("2"),
  Signature: z.string(),
  SigningCertURL: z.string(),
};

const snsMessageSchema = z.discriminatedUnion("Type", [
  z.object({ ...signed, Type: z.literal("Notification"), Subject: z.string().optional() }),
  z.object({
    ...signed,
    Type: z.enum(["SubscriptionConfirmation", "UnsubscribeConfirmation"]),
    SubscribeURL: z.string(),
    Token: z.string(),
  }),
]);

export type SnsMessage = z.infer<typeof snsMessageSchema>;

/** In the order they are signed. */
const SIGNED_FIELDS = [
  "Message",
  "MessageId",
  "Subject",
  "SubscribeURL",
  "Timestamp",
  "Token",
  "TopicArn",
  "Type",
];

/** SNS gives up on an answer after 15 seconds. */
const AWS_TIMEOUT_MS = 5_000;
const DOWNLOADS = { windowSeconds: 60, max: 10 };

function configuredTopic(): { arn: string; origin: string } {
  const arn = config.MAIL_SES_EVENTS_TOPIC_ARN;
  if (!arn) {
    throw new ServiceUnavailableError("Email events are not configured", {
      missing: ["MAIL_SES_EVENTS_TOPIC_ARN"],
    });
  }
  return { arn, origin: `https://sns.${arn.split(":")[3]}.amazonaws.com` };
}

async function askAws(url: string): Promise<string> {
  try {
    const res = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(AWS_TIMEOUT_MS),
    });
    if (res.ok) return await res.text();
  } catch {
    // Same answer as a refusal: SNS sends the message again.
  }
  throw new ServiceUnavailableError("Amazon SNS did not answer");
}

const certificates = new Map<string, Promise<X509Certificate>>();

async function download(url: string, ip: string): Promise<X509Certificate> {
  const { allowed, retryAfterSeconds } = await consumeRateLimit("sns-certificate", ip, DOWNLOADS);
  if (!allowed) {
    throw new ServiceUnavailableError("Too many certificates", undefined, retryAfterSeconds);
  }
  return new X509Certificate(await askAws(url));
}

/** Kept while the process lives: a burst of messages shares one download. */
async function certificateAt(url: string, ip: string): Promise<X509Certificate> {
  let certificate = certificates.get(url);
  if (!certificate) {
    certificate = download(url, ip);
    certificates.set(url, certificate);
  }
  try {
    return await certificate;
  } catch (error) {
    certificates.delete(url);
    throw error;
  }
}

function parse(raw: Buffer): SnsMessage {
  let body: unknown;
  try {
    body = JSON.parse(raw.toString("utf8"));
  } catch {
    throw new BadRequestError("Not an Amazon SNS message");
  }
  const { data } = snsMessageSchema.safeParse(body);
  if (!data) throw new BadRequestError("Not an Amazon SNS message with signature version 2");
  return data;
}

function hasValidSignature(message: SnsMessage, certificate: X509Certificate): boolean {
  const now = new Date();
  if (now < new Date(certificate.validFrom) || now > new Date(certificate.validTo)) return false;
  const values = new Map<string, string>(Object.entries(message));
  const text = SIGNED_FIELDS.filter((field) => values.has(field))
    .map((field) => `${field}\n${values.get(field)}\n`)
    .join("");
  const signature = Buffer.from(message.Signature, "base64");
  return verify("sha256", Buffer.from(text), certificate.publicKey, signature);
}

/** Only what the configured topic sent. Nothing is downloaded for anybody else's message. */
export async function readSnsMessage(raw: Buffer, ip: string): Promise<SnsMessage> {
  const { arn, origin } = configuredTopic();
  const message = parse(raw);
  if (message.TopicArn !== arn) throw new UnauthorizedError("Unknown topic");
  const { SigningCertURL: url } = message;
  const file = url.startsWith(`${origin}/`) ? url.slice(origin.length + 1) : "";
  if (!/^SimpleNotificationService-[0-9a-f]{1,64}\.pem$/.test(file)) {
    throw new UnauthorizedError("Unknown certificate");
  }
  if (!hasValidSignature(message, await certificateAt(url, ip))) {
    throw new UnauthorizedError("Invalid signature");
  }
  return message;
}

/** Builds the address instead of following the one in the message. */
export async function confirmSubscription(token: string): Promise<void> {
  const { arn, origin } = configuredTopic();
  const query = new URLSearchParams({
    ...{ Action: "ConfirmSubscription", TopicArn: arn, Token: token },
  });
  await askAws(`${origin}/?${query}`);
}
