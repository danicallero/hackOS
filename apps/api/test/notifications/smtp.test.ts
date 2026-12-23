import type { AddressInfo } from "node:net";
import { createServer } from "node:net";
import { describe, expect, it } from "vitest";
import {
  sendViaSmtp,
  smtpTransportOptions,
} from "../../src/modules/notifications/channels/email-adapters/smtp.js";
import type { MailConfig } from "../../src/modules/notifications/channels/email-types.js";
import {
  PermanentDispatchError,
  UnconfirmedDispatchError,
} from "../../src/modules/notifications/errors.js";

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

type LostAt = "EHLO" | "the end of the message";

interface Relay {
  lostAt?: LostAt;
  /** What it says when it takes the message. Without it, it closes the connection there. */
  taken?: string;
  mail?: Partial<MailConfig>;
}

/** Answers every RCPT TO with `reply`. */
async function sendThroughRelay(
  reply: string,
  { lostAt, taken, mail }: Relay = {},
): Promise<unknown> {
  const received: string[] = [];
  const server = createServer((socket) => {
    let isBody = false;
    socket.write("220 stub\r\n");
    socket.on("data", (data) => {
      for (const line of data.toString().split("\r\n").filter(Boolean)) {
        received.push(line);
        if (line === "." && taken) {
          isBody = false;
          socket.write(`${taken}\r\n`);
        } else if ((lostAt && line.startsWith(lostAt)) || line === ".") socket.destroy();
        else if (isBody) continue;
        else if (line === "DATA") {
          isBody = true;
          socket.write("354 go on\r\n");
        } else if (line.startsWith("RCPT")) socket.write(`${reply}\r\n`);
        else if (line.startsWith("QUIT")) socket.end("221 bye\r\n");
        else socket.write("250 ok\r\n");
      }
    });
    socket.on("error", () => {});
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  try {
    const id = await sendViaSmtp(
      {
        provider: "smtp",
        fromAddress: "from@test.local",
        fromName: "hackOS",
        smtpHost: "127.0.0.1",
        smtpPort: port,
        smtpSecure: false,
        smtpRequireTls: false,
        ...mail,
      },
      { to: "to@test.local", subject: "s", html: "b", text: "b", trackingKey: "key-1" },
    );
    return { id, received };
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
    expect(err).not.toBeInstanceOf(UnconfirmedDispatchError);
  });

  it("knows whether the relay may have the message when the connection is lost (#1420)", async () => {
    const lost = await sendThroughRelay("250 ok", { lostAt: "the end of the message" });
    expect(lost).toBeInstanceOf(UnconfirmedDispatchError);
    const early = await sendThroughRelay("250 ok", { lostAt: "EHLO" });
    expect(early).toBeInstanceOf(Error);
    expect(early).not.toBeInstanceOf(UnconfirmedDispatchError);
  });
});

describe("the id of a message in Amazon SES (H52, #1420)", () => {
  const id = "0107019b1a2b3c4d-1a2b3c4d-1111-2222-3333-444455556666-000000";
  const reporting = { sesConfigurationSet: "hackos-test", reportsResults: true };
  const tags = "X-Ses-Message-Tags: hackos-message=key-1";

  it("is what SES answers when it takes the message", async () => {
    const taken = await sendThroughRelay("250 ok", { taken: `250 Ok ${id}`, mail: reporting });
    expect(taken).toMatchObject({ id, received: expect.arrayContaining([tags]) });
  });

  it("is not kept when nobody will report on it, or the relay is not SES", async () => {
    const mail = { sesConfigurationSet: "hackos-test" };
    const silent = await sendThroughRelay("250 ok", { taken: `250 Ok ${id}`, mail });
    expect(silent).toMatchObject({ id: null, received: expect.not.arrayContaining([tags]) });
    const taken = "250 2.0.0 Ok: queued as 4XyZ";
    expect(await sendThroughRelay("250 ok", { taken, mail: reporting })).toMatchObject({
      id: null,
    });
  });
});
