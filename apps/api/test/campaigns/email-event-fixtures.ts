import { execFileSync } from "node:child_process";
import { sign } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, type Mock, vi } from "vitest";
import { config } from "../../src/config.js";
import type { useTestApp } from "../helpers.js";

export const TOPIC = "arn:aws:sns:eu-north-1:123456789012:hackos-test";
export const AWS = "https://sns.eu-north-1.amazonaws.com";

/** A key made for this run, with a certificate that nobody issued. */
export function testSigner() {
  const dir = mkdtempSync(join(tmpdir(), "hackos-sns-"));
  const [key, cert] = [join(dir, "key.pem"), join(dir, "cert.pem")];
  try {
    execFileSync(
      "/usr/bin/openssl",
      [
        ...["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2"],
        ...["-subj", "/CN=sns.example.com", "-keyout", key, "-out", cert],
      ],
      { stdio: "ignore" },
    );
    return { key: readFileSync(key, "utf8"), cert: readFileSync(cert, "utf8") };
  } finally {
    rmSync(dir, { recursive: true });
  }
}

const signer = testSigner();

type SnsFields = Record<string, string>;

/** The fields, in this order, that AWS documents for each type of message. */
function signature(fields: SnsFields, key: string): string {
  const names = ["Message", "MessageId", "Subject", "SubscribeURL", "Timestamp", "Token"];
  const text = [...names, "TopicArn", "Type"]
    .filter((name) => name in fields)
    .map((name) => `${name}\n${fields[name]}\n`);
  return sign("sha256", Buffer.from(text.join("")), key).toString("base64");
}

interface SesDetails {
  id?: string;
  key?: string;
  to?: string;
  bounce?: { bounceType: string; bounceSubType: string };
  complaint?: { complaintFeedbackType?: string };
}

/** The shape of https://docs.aws.amazon.com/ses/latest/dg/event-publishing-retrieving-sns-examples.html */
export const sesEvent = (eventType: string, { id, key, to, bounce, complaint }: SesDetails) => ({
  eventType,
  mail: {
    timestamp: "2027-02-01T10:00:00.000Z",
    source: "no-reply@updates.example.com",
    messageId: id ?? "somebody-else",
    destination: [to ?? "someone@example.com"],
    headers: [{ name: "Subject", value: "Applications are open" }],
    tags: {
      "ses:configuration-set": ["hackos-test"],
      ...(key && { "hackos-message": [key] }),
    },
  },
  ...(bounce && { bounce: { ...bounce, bouncedRecipients: [{ emailAddress: to }] } }),
  ...(complaint && { complaint }),
});

export const PERMANENT = { bounceType: "Permanent", bounceSubType: "General" };
export const TEMPORARY = { bounceType: "Transient", bounceSubType: "MailboxFull" };

export function emailEvents(getApp: ReturnType<typeof useTestApp>) {
  const answers = new Map<string, () => Response>();
  const asked: Mock<(url: string, init?: RequestInit) => void> = vi.fn();
  let certificates = 0;
  let certificateUrl = "";

  beforeEach(() => {
    config.MAIL_SES_EVENTS_TOPIC_ARN = TOPIC;
    config.MAIL_SES_CONFIGURATION_SET = "hackos-test";
    // The API keeps the ones it knows, so each test has its own.
    certificates += 1;
    certificateUrl = `${AWS}/SimpleNotificationService-${certificates.toString(16)}.pem`;
    answers.clear();
    answers.set(certificateUrl, () => new Response(signer.cert));
    asked.mockReset();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      asked(String(url), init);
      return answers.get(String(url))?.() ?? new Response("", { status: 404 });
    });
  });
  afterEach(() => {
    config.MAIL_SES_EVENTS_TOPIC_ARN = undefined;
    config.MAIL_SES_CONFIGURATION_SET = undefined;
    vi.restoreAllMocks();
  });

  /** What SNS sends, signed with everything in `fields`. */
  function signed(fields: SnsFields, key = signer.key): SnsFields {
    const all: SnsFields = {
      MessageId: "22b80b92-fdea-4c2c-8f9d-bdfb0c7bf324",
      TopicArn: TOPIC,
      Timestamp: "2027-02-01T10:00:00.000Z",
      SignatureVersion: "2",
      SigningCertURL: certificateUrl,
      ...fields,
    };
    return { ...all, Signature: signature(all, key) };
  }

  const notification = (message: unknown, extra: SnsFields = {}, key?: string) =>
    signed(
      {
        Type: "Notification",
        Subject: "Amazon SES Email Event Notification",
        Message: typeof message === "string" ? message : JSON.stringify(message),
        ...extra,
      },
      key,
    );

  const subscription = (Type: "SubscriptionConfirmation" | "UnsubscribeConfirmation") =>
    signed({
      ...{ Type, Token: "a b&c", SubscribeURL: "https://example.com/trap" },
      Message: "You have chosen to subscribe to the topic",
    });

  const post = async (body: unknown, remoteAddress = "192.0.2.1") =>
    (await getApp()).inject({
      method: "POST",
      url: "/api/campaigns/email-events",
      headers: { "content-type": "text/plain; charset=UTF-8" },
      payload: typeof body === "string" ? body : JSON.stringify(body),
      remoteAddress,
    });

  /** Something SES says, through SNS. */
  async function report(eventType: string, details: SesDetails) {
    const res = await post(notification(sesEvent(eventType, details)));
    expect(res.statusCode, res.body).toBe(202);
  }

  return {
    ...{ answers, asked, notification, subscription, post, report },
    certificateUrl: () => certificateUrl,
  };
}
