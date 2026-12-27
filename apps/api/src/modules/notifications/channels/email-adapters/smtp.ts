import nodemailer from "nodemailer";
import { PermanentDispatchError, UnconfirmedDispatchError } from "../../errors.js";
import type { MailConfig, MailMessage } from "../email-types.js";

/** H52: port 587 requires a STARTTLS upgrade; SMTP_SECURE=true selects implicit TLS (465). */
export function smtpTransportOptions(mail: MailConfig) {
  return {
    host: mail.smtpHost,
    port: mail.smtpPort,
    secure: mail.smtpSecure,
    // `requireTLS` only applies to STARTTLS.
    ...(mail.smtpSecure ? {} : { requireTLS: mail.smtpRequireTls }),
    // Keep certificate validation tied to the public mail hostname when the
    // TCP connection must target a private relay address.
    ...(mail.smtpTlsServername ? { tls: { servername: mail.smtpTlsServername } } : {}),
    auth: mail.smtpUser ? { user: mail.smtpUser, pass: mail.smtpPass } : undefined,
    pool: true,
    maxConnections: 5,
    maxMessages: 100,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  };
}

interface Handover {
  onHandover?: () => void;
}

let pooledTransport: ReturnType<typeof nodemailer.createTransport> | null = null;
let pooledTransportKey = "";

function transportFor(mail: MailConfig) {
  const key = JSON.stringify({
    provider: mail.provider,
    fromAddress: mail.fromAddress,
    fromName: mail.fromName,
    smtpHost: mail.smtpHost,
    smtpTlsServername: mail.smtpTlsServername,
    smtpPort: mail.smtpPort,
    smtpUser: mail.smtpUser,
    smtpSecure: mail.smtpSecure,
    smtpRequireTls: mail.smtpRequireTls,
  });
  if (!pooledTransport || pooledTransportKey !== key) {
    pooledTransport?.close();
    pooledTransport = nodemailer.createTransport(smtpTransportOptions(mail));
    pooledTransport.use("stream", (outgoing, done) => {
      const { onHandover } = outgoing.data as Handover;
      // Read only once the relay has let hackOS in and the message starts to go out.
      outgoing.message.processFunc((content) => {
        onHandover?.();
        return content;
      });
      done();
    });
    pooledTransportKey = key;
  }
  return pooledTransport;
}

export async function sendViaSmtp(mail: MailConfig, message: MailMessage): Promise<void> {
  const from = message.from ?? { address: mail.fromAddress, name: mail.fromName };
  let wasHandedOver = false;
  const handover: Handover = {
    onHandover: () => {
      wasHandedOver = true;
    },
  };
  const sending = transportFor(mail).sendMail({
    ...handover,
    from: `${from.name} <${from.address}>`,
    ...(mail.replyTo ? { replyTo: mail.replyTo } : {}),
    to: message.to,
    subject: message.subject,
    html: message.html,
    text: message.text,
    attachments: message.attachments,
    // Gateways such as Exchange Online treat auto-generated mail as transactional and suppress
    // auto-replies.
    headers: {
      ...message.headers,
      "Auto-Submitted": "auto-generated",
      "X-Auto-Response-Suppress": "All",
      ...(mail.sesConfigurationSet ? { "X-SES-CONFIGURATION-SET": mail.sesConfigurationSet } : {}),
    },
  });
  try {
    await sending;
  } catch (err) {
    if (isPermanentRecipientRejection(err)) {
      throw new PermanentDispatchError(`SMTP relay rejected the recipient: ${err.message}`);
    }
    if (wasHandedOver && (err as { responseCode?: number }).responseCode === undefined) {
      throw new UnconfirmedDispatchError(`SMTP relay did not answer: ${(err as Error).message}`);
    }
    throw err;
  }
}

/** 4xx stays retryable. */
function isPermanentRecipientRejection(err: unknown): err is Error {
  const { code, rejectedErrors } = err as {
    code?: string;
    rejectedErrors?: { responseCode?: number }[];
  };
  return (
    code === "EENVELOPE" &&
    !!rejectedErrors?.length &&
    rejectedErrors.every((rejected) => (rejected.responseCode ?? 0) >= 500)
  );
}
