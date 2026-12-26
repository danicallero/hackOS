export interface MailMessage {
  to: string;
  /** Overrides MailConfig.fromAddress/fromName for this message (account emails). */
  from?: { address: string; name: string };
  subject: string;
  html: string;
  text: string;
  /** Added to the ones every message has, which win. */
  headers?: Record<string, string>;
  /** Comes back in what the mail service reports about this message (#1420). */
  trackingKey?: string;
  attachments?: { filename: string; content: Buffer; cid: string; contentType: string }[];
}

/** H52: the relay is fixed at deploy time by env vars; there is no runtime mail settings table. */
export interface MailConfig {
  provider: "smtp";
  fromAddress: string;
  fromName: string;
  /** Sender of `auth.*` emails; falls back to fromAddress/fromName. */
  authFromAddress?: string;
  authFromName?: string;
  replyTo?: string;
  sesConfigurationSet?: string;
  /** SES tells hackOS what happens to each message. */
  reportsResults?: boolean;
  smtpHost: string;
  smtpTlsServername?: string;
  smtpPort: number;
  smtpUser?: string;
  smtpPass?: string;
  smtpSecure: boolean;
  smtpRequireTls: boolean;
}
