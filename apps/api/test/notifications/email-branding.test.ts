import "./env.js";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { App } from "../../src/app.js";
import { config } from "../../src/config.js";
import { pool } from "../../src/db/pool.js";
import { translateEmail } from "../../src/lib/i18n.js";
import { prepareEmail } from "../../src/modules/notifications/channels/email.js";
import { renderEmailTemplate } from "../../src/modules/notifications/templates.js";
import { asUser, buildTestApp, createUserWithCapabilities } from "../helpers.js";
import { getMailpitMessage, mailpitRecipient, waitForMailpit } from "./mailpit-helpers.js";
import { resetNotificationsState } from "./notif-helpers.js";

/** H52 */

let app: App;

beforeAll(async () => {
  app = await buildTestApp();
});

beforeEach(async () => {
  await resetNotificationsState();
});

async function deliverEmail(...args: Parameters<typeof prepareEmail>): Promise<void> {
  const deliver = await prepareEmail(...args);
  await deliver();
}

afterAll(async () => {
  await app?.close();
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

async function waitForMessage(recipient: string) {
  return getMailpitMessage((await waitForMailpit(recipient)).ID);
}

describe("layout", () => {
  it("swaps the navy and cream logo with the color scheme and never uses the red one", () => {
    const { html } = renderEmailTemplate({ template: "generic", subject: "s", body: "b" }, "en");
    expect(html).toContain("/email/hackudc-2027-navy.png");
    expect(html).toContain("/email/hackudc-2027-dark.png");
    expect(html).not.toContain("/email/hackudc-2027.png");
    expect(html).toContain("[data-ogsc] .email-logo-light");
  });

  it("uses an ink button and renders a security PIN as a code", () => {
    const { html } = renderEmailTemplate(
      {
        template: "auth.accountRemovalPin",
        vars: { name: "Ana", pin: "250932", expiresMinutes: 10 },
      },
      "en",
    );
    expect(html).toContain('class="email-code"');
    const verify = renderEmailTemplate(
      { template: "auth.verify", vars: { name: "Ana", verifyUrl: "https://x.test/v" } },
      "en",
    );
    expect(verify.html).toMatch(/class="email-btn"[\s\S]*background:#030846/);
  });

  it.each([
    "es",
    "gl",
    "en",
  ] as const)("links project invitations to My Projects (%s)", (language) => {
    const rendered = renderEmailTemplate(
      { template: "project.invite", vars: { projectName: "Testing", inviterName: "Daniel" } },
      language,
    );
    const url = new URL("/my-project", config.WEB_URL).toString();
    expect(rendered.html).toContain(`href="${url}"`);
    expect(rendered.html).toContain('class="email-btn"');
    expect(rendered.text).toContain(url);
    expect(rendered.text).not.toContain("{{");
  });

  it.each([
    "es",
    "gl",
    "en",
  ] as const)("preserves names, deadline and both actions in acceptance and reminders (%s, H14/H15/H52)", (language) => {
    const confirmUrl = "https://event.test/applications/confirm#token=sample";
    const declineUrl = "https://event.test/applications/decline#token=sample";
    const details = translateEmail("mail.application.decision.confirmationDetails", language, {
      confirmUrl,
      declineUrl,
      deadlineNotice: translateEmail("mail.application.decision.confirmationDeadline", language, {
        deadline: "20/11/2026 18:00 CET",
      }),
    });
    for (const template of [
      "application.decision",
      "application.confirmationReminder",
      "application.confirmationLastChance",
    ]) {
      const rendered = renderEmailTemplate(
        {
          template,
          vars: {
            name: "Ana & Breo",
            eventName: "Example Event",
            applicationName: "Participants",
            decision: "accepted",
            decisionDetails: details,
            confirmationDetails: details,
          },
        },
        language,
      );
      expect(rendered.text).toContain("Ana & Breo");
      expect(rendered.text).toContain("Example Event");
      expect(rendered.text).toContain("20/11/2026 18:00 CET");
      expect(rendered.text).toContain(confirmUrl);
      expect(rendered.text).toContain(declineUrl);
      expect(rendered.html).toContain("Ana &amp; Breo");
      expect(rendered.html).toMatch(
        /class="email-btn"[\s\S]*href="https:\/\/event.test\/applications\/confirm#token=sample"/,
      );
      expect(rendered.html).toMatch(
        /class="email-btn-secondary"[\s\S]*href="https:\/\/event.test\/applications\/decline#token=sample"/,
      );
      expect(rendered.html).not.toContain("{{");
      expect(rendered.text).not.toContain("{{");
      if (template === "application.decision") expect(rendered.text).toContain("Participants");
    }
  });
});

describe("senders", () => {
  it("sends account and decision emails from the transactional sender and the rest from the notifications sender", async () => {
    const mail = {
      provider: "smtp" as const,
      fromAddress: "notify@notify.example.org",
      fromName: "hackOS",
      authFromAddress: "no-reply@auth.example.org",
      authFromName: "hackOS accounts",
      replyTo: "help@example.org",
      smtpHost: config.SMTP_HOST,
      smtpPort: config.SMTP_PORT,
      smtpSecure: false,
      smtpRequireTls: false,
    };
    const { rows } = await pool.query(
      `INSERT INTO users (email, name, language) VALUES ('who@test.local', 'Who', 'en') RETURNING id`,
    );
    const userId = rows[0].id as number;

    const accountRecipient = mailpitRecipient();
    await deliverEmail(
      pool,
      userId,
      {
        template: "auth.verify",
        recipient: accountRecipient,
        vars: { name: "Who", verifyUrl: "http://x" },
      },
      mail,
    );
    const account = await waitForMessage(accountRecipient);
    expect(account.From).toMatchObject({ Address: "no-reply@auth.example.org" });
    expect(account.ReplyTo[0]?.Address).toBe("help@example.org");

    const decisionRecipient = mailpitRecipient();
    await deliverEmail(
      pool,
      userId,
      {
        template: "application.decision",
        recipient: decisionRecipient,
        vars: {
          name: "Who",
          decision: "accepted",
          applicationName: "Hackers",
          decisionDetails: "",
        },
      },
      mail,
    );
    const decision = await waitForMessage(decisionRecipient);
    expect(decision.From).toMatchObject({ Address: "no-reply@auth.example.org" });

    const returnedRecipient = mailpitRecipient();
    await deliverEmail(
      pool,
      userId,
      {
        template: "application.returned",
        recipient: returnedRecipient,
        vars: { name: "Who", applicationName: "Hackers", applicationUrl: "http://x" },
      },
      mail,
    );
    const returned = await waitForMessage(returnedRecipient);
    expect(returned.From).toMatchObject({ Address: "no-reply@auth.example.org" });

    const draftReminderRecipient = mailpitRecipient();
    await deliverEmail(
      pool,
      userId,
      {
        template: "application.draftReminder1",
        recipient: draftReminderRecipient,
        vars: { name: "Who" },
      },
      mail,
    );
    const draftReminder = await waitForMessage(draftReminderRecipient);
    expect(draftReminder.From).toMatchObject({ Address: "notify@notify.example.org" });

    const noticeRecipient = mailpitRecipient();
    await deliverEmail(
      pool,
      userId,
      { template: "generic", recipient: noticeRecipient, subject: "Hi", body: "There" },
      mail,
    );
    const notice = await waitForMessage(noticeRecipient);
    expect(notice.From).toMatchObject({ Address: "notify@notify.example.org" });
  });
});

describe("POST /api/notifications/test-email", () => {
  it("requires the send capability", async () => {
    const { createUser } = await import("../helpers.js");
    const res = await app.inject({
      method: "POST",
      url: "/api/notifications/test-email",
      headers: { ...asUser(await createUser()), "idempotency-key": "t1" },
      payload: { to: "a@b.test", subject: "s", body: "b" },
    });
    expect(res.statusCode).toBe(403);
  });

  it("delivers one branded notice to the address and audits it", async () => {
    const recipient = mailpitRecipient();
    const actor = await createUserWithCapabilities(["notifications:send"]);
    const res = await app.inject({
      method: "POST",
      url: "/api/notifications/test-email",
      headers: { ...asUser(actor), "idempotency-key": "t2" },
      payload: {
        to: recipient,
        subject: "Prueba de entrega",
        body: "Hola, esto es una prueba.",
      },
    });
    expect(res.statusCode).toBe(200);

    const message = await waitForMessage(recipient);
    expect(message.Subject).toBe("Prueba de entrega");
    expect(message.From.Address).toBe(config.MAIL_FROM_ADDRESS);
    expect(message.HTML).toContain("Hola, esto es una prueba.");

    const { rows } = await pool.query(
      `SELECT action, actor_id FROM audit_log WHERE entity_type = 'email'`,
    );
    expect(rows).toEqual([{ action: "test_email_sent", actor_id: actor }]);
  });
});
