import type { AddressInfo } from "node:net";
import { createServer } from "node:net";
import { describe, expect, it } from "vitest";
import type { MailConfig } from "../../src/modules/notifications/channels/email.js";
import {
  sendViaSmtp,
  smtpTransportOptions,
} from "../../src/modules/notifications/channels/email-adapters/smtp.js";
import { PermanentDispatchError } from "../../src/modules/notifications/errors.js";

const baseMail: MailConfig = {
  provider: "smtp",
  fromAddress: "noreply@example.test",
  fromName: "hackOS",
  smtpHost: "smtp.example.test",
  smtpPort: 587,
  smtpSecure: false,
  smtpRequireTls: true,
};

describe("SMTP transport security", () => {
  it("requires STARTTLS for a submission relay", () => {
    expect(smtpTransportOptions(baseMail)).toMatchObject({
      host: "smtp.example.test",
      port: 587,
      secure: false,
      requireTLS: true,
    });
  });

  it("uses implicit TLS for SMTPS without attempting STARTTLS", () => {
    expect(smtpTransportOptions({ ...baseMail, smtpPort: 465, smtpSecure: true })).toEqual({
      host: "smtp.example.test",
      port: 465,
      secure: true,
      auth: undefined,
      pool: true,
      maxConnections: 5,
      maxMessages: 100,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 30_000,
    });
  });

  it("uses an explicit TLS server name for a private relay address", () => {
    expect(
      smtpTransportOptions({
        ...baseMail,
        smtpHost: "10.33.66.156",
        smtpTlsServername: "mail.gpul.org",
      }),
    ).toMatchObject({
      host: "10.33.66.156",
      tls: { servername: "mail.gpul.org" },
    });
  });
});

/** Minimal relay that answers every RCPT TO with `reply`. */
async function sendThroughRelay(reply: string): Promise<unknown> {
  const server = createServer((socket) => {
    socket.write("220 stub\r\n");
    socket.on("data", (data) => {
      for (const line of data.toString().split("\r\n").filter(Boolean)) {
        if (line.startsWith("RCPT")) socket.write(`${reply}\r\n`);
        else if (line.startsWith("QUIT")) socket.end("221 bye\r\n");
        else socket.write("250 ok\r\n");
      }
    });
    socket.on("error", () => {});
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    await sendViaSmtp(
      {
        provider: "smtp",
        fromAddress: "from@test.local",
        fromName: "hackOS",
        smtpHost: "127.0.0.1",
        smtpPort: port,
        smtpSecure: false,
        smtpRequireTls: false,
      },
      { to: "to@test.local", subject: "s", html: "b", text: "b" },
    );
    return null;
  } catch (err) {
    return err;
  } finally {
    server.close();
  }
}

describe("SMTP recipient rejection (H52)", () => {
  it("treats a 5xx rejection as permanent", async () => {
    expect(await sendThroughRelay("550 no such user")).toBeInstanceOf(PermanentDispatchError);
  });

  it("keeps a 4xx rejection retryable", async () => {
    const err = await sendThroughRelay("450 try later");
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(PermanentDispatchError);
  });
});
