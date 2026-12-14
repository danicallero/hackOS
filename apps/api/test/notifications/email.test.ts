import "./env.js";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { pool } from "../../src/db/pool.js";
import { drainOutboxOnce } from "../../src/modules/notifications/dispatcher.js";
import { notify } from "../../src/modules/notifications/service.js";
import { createUser } from "../helpers.js";
import {
  getMailpitMessage,
  listMailpitMessages,
  MAILPIT_BASE,
  mailpitRecipient,
  waitForMailpit,
} from "./mailpit-helpers.js";
import {
  enqueueOutbox,
  getOutboxRow,
  resetNotificationsState,
  setUserLanguage,
} from "./notif-helpers.js";

/**
 * Email channel (H52): real SMTP delivery asserted through Mailpit's REST
 * API, i18n template selection from users.language, and generic fallback.
 */

beforeEach(async () => {
  await resetNotificationsState();
});

afterAll(async () => {
  const { stopQueues } = await import("../../src/lib/queues.js");
  const { closeValkey } = await import("../../src/lib/valkey.js");
  await stopQueues();
  await closeValkey();
  await pool.end();
});

describe("SMTP via Mailpit (default dev provider)", () => {
  it("delivers a real branded email end-to-end through the dispatcher (H52)", async () => {
    const recipient = mailpitRecipient();
    const userId = await createUser({ email: recipient, name: "Ada" });
    const [id] = await notify(pool, {
      userId,
      category: "queue",
      channels: ["email"],
      payload: {
        template: "queue.called",
        vars: { name: "Ada", teamName: "Rocket", challengeName: "General", roomName: "Sala 3" },
      },
    });

    const result = await drainOutboxOnce();
    expect(result.sent).toBe(1);
    expect((await getOutboxRow(id as number)).status).toBe("sent");

    const message = await waitForMailpit(recipient);
    expect(message.Subject).toBe("Your team was called");
    expect(message.To[0]!.Address).toBe(recipient);

    const detail = await getMailpitMessage(message.ID);
    expect(detail.Text).toContain("Sala 3");
    expect(detail.Text).toContain("Rocket");
    expect(detail.HTML).toContain("hackOS"); // branded wrapper
    expect(detail.HTML).toContain('<html lang="en">');
    expect(detail.HTML).toContain("This is an automated message.");
    expect(detail.Text).toContain("This is an automated message.");
    expect(detail.Text).toContain("If you were not expecting this email");
    expect(detail.HTML).toContain("If you were not expecting this email");
    expect(detail.Text).toContain("hackudc@gpul.org");
    expect(detail.HTML).toContain("This is an automated message");
    expect(detail.HTML).toContain('href="mailto:hackudc@gpul.org"');
  });

  it("selects the template language from users.language (gl), not the payload (i18n)", async () => {
    const recipient = mailpitRecipient();
    const userId = await createUser({ email: recipient });
    await setUserLanguage(userId, "gl");
    await enqueueOutbox(
      userId,
      "email",
      { template: "queue.called", vars: { name: "Breo", roomName: "Sala 1" } },
      "queue",
    );

    await drainOutboxOnce();
    const message = await waitForMailpit(recipient);
    expect(message.Subject).toBe("Chamaron ao teu equipo");
    const detail = await getMailpitMessage(message.ID);
    expect(detail.HTML).toContain('<html lang="gl">');
    expect(detail.HTML).toContain("Esta é unha mensaxe automática.");
  });

  it("falls back to English for an unsupported language", async () => {
    const recipient = mailpitRecipient();
    const userId = await createUser({ email: recipient });
    await setUserLanguage(userId, "fr");
    await enqueueOutbox(userId, "email", { template: "auth.reset", vars: { name: "Remi" } });

    await drainOutboxOnce();
    const message = await waitForMailpit(recipient);
    expect(message.Subject).toBe("Reset your hackOS password");
  });

  it.each([
    ["es", "Lamentablemente", "Esperamos verte en próximas ediciones"],
    ["gl", "Lamentablemente", "Agardamos verte en próximas edicións"],
    ["en", "Unfortunately", "We hope to see you at a future edition"],
  ])("delivers a considerate rejection in %s without internal status keys (H14/H52)", async (language, outcome, closing) => {
    const recipient = mailpitRecipient();
    const userId = await createUser({ email: recipient });
    await setUserLanguage(userId, language);
    await enqueueOutbox(
      userId,
      "email",
      {
        template: "application.decision",
        vars: {
          name: "Ada",
          applicationName: "Participants",
          eventName: "HackUDC 2027",
          decision: "rejected",
          decisionDetails: "",
        },
      },
      "application",
    );
    await drainOutboxOnce();
    const message = await waitForMailpit(recipient);
    const detail = await getMailpitMessage(message.ID);
    expect(detail.Text).toContain(outcome);
    expect(detail.Text).toContain(closing);
    expect(detail.Text).toContain("HackUDC 2027");
    expect(detail.Text).toContain("Participants");
    expect(detail.Text).not.toContain("rejected");
    expect(detail.Text).not.toContain("{{");
    expect(detail.HTML).not.toContain("/applications/confirm");
    expect(message.Subject).not.toContain("rejected");
  });

  it.each([
    ["es", "Configura tu cuenta de hackOS", "el rol:", "los roles:"],
    ["gl", "Configura a túa conta de hackOS", "o rol:", "os roles:"],
    ["en", "Set up your hackOS account", "the role:", "the roles:"],
  ])("delivers account setup with sender, event and singular/plural roles in %s (H10/H52)", async (language, subject, singular, plural) => {
    const userId = await createUser({ email: "organizer@test.local" });
    for (const roleNames of [["Mentor"], ["Mentor", "Judge"]]) {
      const recipient = mailpitRecipient();
      await enqueueOutbox(
        userId,
        "email",
        {
          template: "auth.invite",
          recipient,
          language,
          vars: {
            inviterName: "Ada <Lovelace>",
            eventName: "HackUDC 2027",
            roleNames,
            enterpriseName: "ACME",
            claimUrl: "https://os.example.org/claim-account?token=test",
          },
        },
        "auth",
      );
      expect((await drainOutboxOnce()).sent).toBe(1);
      const message = await waitForMailpit(recipient);
      expect(message.Subject).toBe(subject);
      expect(message.To[0]!.Address).toBe(recipient);
      const detail = await getMailpitMessage(message.ID);
      expect(detail.Text).toContain("Ada <Lovelace>");
      expect(detail.HTML).toContain("Ada &lt;Lovelace&gt;");
      expect(detail.Text).toContain("HackUDC 2027");
      expect(detail.Text).toContain(roleNames.length === 1 ? singular : plural);
      expect(detail.Text).toContain(roleNames.join(", "));
      expect(detail.Text).toContain("ACME");
      expect(detail.Text).toContain("hackudc@gpul.org");
      expect(detail.HTML).toContain('href="mailto:hackudc@gpul.org"');
      expect(detail.Text).not.toMatch(/password|contrase[ñn]a|contrasinal|\{\{/i);
    }
  });

  it("renders previously queued invitations without missing context placeholders (H10)", async () => {
    const { renderEmailTemplate } = await import("../../src/modules/notifications/templates.js");
    for (const language of ["es", "gl", "en"] as const) {
      const message = renderEmailTemplate(
        { template: "auth.invite", vars: { claimUrl: "https://os.example.org/claim-account" } },
        language,
      );
      expect(message.text).toContain("https://os.example.org/claim-account");
      expect(message.text).not.toContain("{{");
      expect(message.text).not.toContain("undefined");
    }
  });

  it("unknown template falls back to generic rendering of the payload", async () => {
    const recipient = mailpitRecipient();
    const userId = await createUser({ email: recipient });
    await enqueueOutbox(userId, "email", {
      template: "totally.unknown",
      subject: "Custom subject",
      body: "Custom body text",
    });

    await drainOutboxOnce();
    const message = await waitForMailpit(recipient);
    expect(message.Subject).toBe("Custom subject");
    const detail = await getMailpitMessage(message.ID);
    expect(detail.Text).toContain("Custom body text");
  });

  it("payload.recipient and payload.language override the user row (H6/H10 flows)", async () => {
    // user row says English + their primary address; payload overrides both,
    // for invitations sent before the recipient has selected a language.
    const recipient = mailpitRecipient();
    const userId = await createUser({ email: "primary@test.local" });
    await setUserLanguage(userId, "en");
    await enqueueOutbox(
      userId,
      "email",
      {
        template: "auth.verify",
        language: "es",
        recipient,
        vars: { name: "Ana", verifyUrl: "http://verify" },
      },
      "auth",
    );

    await drainOutboxOnce();
    const message = await waitForMailpit(recipient);
    expect(message.To[0]!.Address).toBe(recipient);
    expect(message.Subject).toBe("Confirma tu correo para hackOS"); // es, not en
    const detail = await getMailpitMessage(message.ID);
    expect(detail.Text).toContain("http://verify");
  });
});

describe("event reminder email (H28,H45,H52)", () => {
  it("delivers an embedded ticket image and the official Wallet artwork through SMTP", async () => {
    const { assignRole, createRole } = await import("../helpers.js");
    const recipient = mailpitRecipient();
    const userId = await createUser({ email: recipient, name: "Ada" });
    await setUserLanguage(userId, "es");
    await assignRole(userId, await createRole([], { eventAccess: true }));
    await pool.query(
      "INSERT INTO event_config (id, name, timezone, event_starts_at) VALUES (1, 'HackUDC 2027', 'Europe/Madrid', '2027-02-19T17:00:00Z')",
    );
    const id = await enqueueOutbox(
      userId,
      "email",
      { template: "event.reminder" },
      "event.reminder",
    );
    expect((await drainOutboxOnce()).sent).toBe(1);
    expect((await getOutboxRow(id)).status).toBe("sent");
    const message = await waitForMailpit(recipient);
    const detail = await getMailpitMessage(message.ID);
    expect(detail.Text).toContain("18:00 CET");
    expect(detail.HTML).toContain('src="cid:event-ticket@hackos"');
    expect(detail.HTML).toContain("apple-wallet-badge-es.png");
    expect(detail.HTML).toContain("google-wallet-button-es.png");
    const raw = await (await fetch(`${MAILPIT_BASE}/api/v1/message/${message.ID}/raw`)).text();
    expect(raw).toContain("Content-ID: <event-ticket@hackos>");
    expect(raw).toContain("Content-Type: image/png");
  });
  it("supersedes a queued reminder after event access is revoked", async () => {
    const recipient = mailpitRecipient();
    const userId = await createUser({ email: recipient });
    const id = await enqueueOutbox(
      userId,
      "email",
      { template: "event.reminder" },
      "event.reminder",
    );
    expect((await drainOutboxOnce()).superseded).toBe(1);
    expect((await getOutboxRow(id)).status).toBe("superseded");
    expect(await listMailpitMessages(recipient)).toEqual([]);
  });
});

describe("unrenderable rows (H52)", () => {
  it("parks an unknown template without subject or body instead of sending it empty", async () => {
    const recipient = mailpitRecipient();
    const userId = await createUser({ email: recipient });
    const id = await enqueueOutbox(userId, "email", { template: "queue.caled", vars: {} });

    await drainOutboxOnce();

    expect(await getOutboxRow(id)).toMatchObject({
      status: "failed",
      last_error: "Unknown notification template: queue.caled",
    });
    expect(await listMailpitMessages(recipient)).toHaveLength(0);
  });
});
