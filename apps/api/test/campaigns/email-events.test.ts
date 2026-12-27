import "./env.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { config } from "../../src/config.js";
import { useTestApp } from "../helpers.js";
import { AWS, emailEvents, sesEvent, TOPIC, testSigner } from "./email-event-fixtures.js";

const { answers, asked, certificateUrl, notification, subscription, post } = emailEvents(
  useTestApp(),
);
const event = sesEvent("Delivery", { id: "somebody-else" });

afterEach(() => {
  vi.useRealTimers();
});

describe("who can report about email (H52, #1420)", () => {
  it("takes what the topic signs, and downloads the certificate once", async () => {
    const all = await Promise.all(Array.from({ length: 20 }, () => post(notification(event))));
    expect(all.map(({ statusCode }) => statusCode)).toEqual(Array(20).fill(202));
    expect(asked).toHaveBeenCalledTimes(1);
    expect(asked).toHaveBeenCalledWith(
      certificateUrl(),
      expect.objectContaining({ redirect: "error", signal: expect.any(AbortSignal) }),
    );
    const { Subject: _, ...fields } = notification(event);
    expect((await post(fields)).statusCode).toBe(401);
  });

  it("refuses a message somebody changed or signed with another key", async () => {
    const real = notification(event);
    const changed = { ...real, Message: JSON.stringify(sesEvent("Complaint", {})) };
    expect((await post(changed)).statusCode).toBe(401);
    expect((await post(notification(event, {}, testSigner().key))).statusCode).toBe(401);
    expect((await post({ ...real, Signature: "" })).statusCode).toBe(401);
  });

  it("refuses the signature version that uses SHA-1", async () => {
    expect((await post(notification(event, { SignatureVersion: "1" }))).statusCode).toBe(400);
  });

  it("refuses another topic of the same region, without asking for anything", async () => {
    const res = await post(notification(event, { TopicArn: `${TOPIC}-other` }));
    expect(res.statusCode).toBe(401);
    expect(asked).not.toHaveBeenCalled();
  });

  it.each([
    "http://sns.eu-north-1.amazonaws.com/SimpleNotificationService-1.pem",
    "https://sns.eu-north-1.amazonaws.com.example.com/SimpleNotificationService-1.pem",
    "https://sns.eu-north-1.amazonaws.com@example.com/SimpleNotificationService-1.pem",
    "https://sns.eu-north-1.amazonaws.com:8443/SimpleNotificationService-1.pem",
    "https://sns.us-east-1.amazonaws.com/SimpleNotificationService-1.pem",
    "https://bucket.s3.eu-north-1.amazonaws.com/SimpleNotificationService-1.pem",
    "https://169.254.169.254/SimpleNotificationService-1.pem",
    `${AWS}/?Action=GetTopicAttributes`,
    `${AWS}/SimpleNotificationService-1.pem?x=1`,
    `${AWS}/other/../SimpleNotificationService-1.pem`,
  ])("never opens a certificate at %s", async (SigningCertURL) => {
    expect((await post(notification(event, { SigningCertURL }))).statusCode).toBe(401);
    expect(asked).not.toHaveBeenCalled();
  });

  it("refuses a certificate that expired", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 5 * 86_400_000 });
    expect((await post(notification(event))).statusCode).toBe(401);
  });

  it("asks SNS to try again when the certificate does not come, and then takes it", async () => {
    const certificate = answers.get(certificateUrl()) as () => Response;
    answers.set(certificateUrl(), () => new Response("", { status: 500 }));
    expect((await post(notification(event))).statusCode).toBe(503);
    answers.set(certificateUrl(), certificate);
    expect((await post(notification(event))).statusCode).toBe(202);
  });

  it("does not let one address ask Amazon for certificates without end", async () => {
    for (let n = 0; n < 15; n += 1) {
      const SigningCertURL = `${AWS}/SimpleNotificationService-ffff${n}.pem`;
      const res = await post(notification(event, { SigningCertURL }), "198.51.100.7");
      expect(res.statusCode).toBe(503);
    }
    expect(asked).toHaveBeenCalledTimes(10);
    expect((await post(notification(event))).statusCode).toBe(202);
  });

  it("refuses what is not an SNS message, or is too big", async () => {
    expect((await post("not json")).statusCode).toBe(400);
    expect((await post({ Type: "Notification" })).statusCode).toBe(400);
    expect((await post("x".repeat(256 * 1024 + 1))).statusCode).toBe(413);
  });

  it("ignores what is not an event, so SNS does not repeat it", async () => {
    for (const message of [
      "Successfully validated SNS topic for Amazon SES event publishing.",
      { eventType: "Open", mail: { messageId: "somebody-else" } },
      { eventType: "Bounce", mail: { messageId: "somebody-else" } },
      { nothing: true },
    ]) {
      expect((await post(notification(message))).statusCode).toBe(202);
    }
  });

  it("is off until the topic is configured, and says which variable is missing", async () => {
    config.MAIL_SES_EVENTS_TOPIC_ARN = undefined;
    const res = await post(notification(event));
    expect(res.statusCode).toBe(503);
    expect(res.json().error.details).toEqual({ missing: ["MAIL_SES_EVENTS_TOPIC_ARN"] });
    expect(asked).not.toHaveBeenCalled();
  });
});

describe("the subscription of the topic (H52, #1420)", () => {
  it("confirms itself at an address of Amazon, never at the one in the message", async () => {
    const url = `${AWS}/?Action=ConfirmSubscription&TopicArn=${encodeURIComponent(TOPIC)}&Token=a+b%26c`;
    answers.set(url, () => new Response("<ConfirmSubscriptionResponse/>"));
    const res = await post(subscription("SubscriptionConfirmation"));
    expect(res.statusCode, res.body).toBe(202);
    expect(asked.mock.calls.map(([address]) => address)).toEqual([certificateUrl(), url]);
  });

  it("is tried again when Amazon does not answer, and confirms nothing that is not signed", async () => {
    const message = subscription("SubscriptionConfirmation");
    expect((await post(message)).statusCode).toBe(503);
    asked.mockClear();
    expect((await post({ ...message, Token: "another" })).statusCode).toBe(401);
    expect(asked).not.toHaveBeenCalled();
  });

  it("does not come back by itself when somebody in AWS ends it", async () => {
    expect((await post(subscription("UnsubscribeConfirmation"))).statusCode).toBe(202);
    expect(asked).toHaveBeenCalledTimes(1);
  });
});
