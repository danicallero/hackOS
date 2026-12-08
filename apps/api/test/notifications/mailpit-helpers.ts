import { afterEach, expect } from "vitest";

/** Mailpit REST assertions use the same isolated inbox as the SMTP target (H52). */
export const MAILPIT_BASE = process.env.TEST_MAILPIT_URL ?? "http://localhost:8025";

export interface MailpitMessageSummary {
  ID: string;
  Subject: string;
  To: { Address: string }[];
}

const recipients = new Set<string>();

export function mailpitRecipient(): string {
  const recipient = `notification-${crypto.randomUUID()}@test.local`;
  recipients.add(recipient);
  return recipient;
}

function recipientSearch(recipient: string): string {
  const query = new URLSearchParams({ query: `to:${recipient}` });
  return `${MAILPIT_BASE}/api/v1/search?${query}`;
}

afterEach(async () => {
  try {
    for (const recipient of recipients) {
      const response = await fetch(recipientSearch(recipient), { method: "DELETE" });
      if (!response.ok) throw new Error(`Mailpit cleanup failed: ${response.status}`);
    }
  } finally {
    recipients.clear();
  }
});

export async function listMailpitMessages(recipient: string): Promise<MailpitMessageSummary[]> {
  const response = await fetch(recipientSearch(recipient));
  if (!response.ok) throw new Error(`Mailpit search failed: ${response.status}`);
  const data = (await response.json()) as { messages?: MailpitMessageSummary[] };
  return data.messages ?? [];
}

export async function getMailpitMessage(id: string): Promise<{
  Subject: string;
  Text: string;
  HTML: string;
  From: { Address: string; Name: string };
  ReplyTo: { Address: string }[];
}> {
  const res = await fetch(`${MAILPIT_BASE}/api/v1/message/${id}`);
  return (await res.json()) as {
    Subject: string;
    Text: string;
    HTML: string;
    From: { Address: string; Name: string };
    ReplyTo: { Address: string }[];
  };
}

export async function waitForMailpit(recipient: string): Promise<MailpitMessageSummary> {
  let messages: MailpitMessageSummary[] = [];
  await expect
    .poll(
      async () => {
        messages = await listMailpitMessages(recipient);
        return messages;
      },
      { timeout: 5000 },
    )
    .toHaveLength(1);
  return messages[0]!;
}
