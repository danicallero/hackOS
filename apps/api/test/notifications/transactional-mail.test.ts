import { createHash } from "node:crypto";
import { LANGS } from "@hackos/shared/locale";
import en from "@hackos/shared/locales/en/email.json" with { type: "json" };
import { describe, expect, it, vi } from "vitest";
import {
  type EmailPayload,
  renderEmailTemplate,
} from "../../src/modules/notifications/templates.js";

/**
 * H52, #1420: campaigns share the wrapper, so a change made for them must not move a byte of the
 * mail people already receive. After an intended copy or theme change, run this file with `-u`.
 */

vi.hoisted(() => {
  process.env.WEB_URL = "https://hackos.example.com";
  process.env.MAIL_REPLY_TO = "help@example.com";
  process.env.MAIL_FROM_ADDRESS = "notices@example.com";
  process.env.APPLE_PASS_ORGANIZATION = "Example Event";
});

type Copy = { [key: string]: string | Copy };

function templateNames(copy: Copy, path: string[] = []): string[] {
  const nested = Object.entries(copy).flatMap(([key, value]) =>
    typeof value === "string" ? [] : templateNames(value, [...path, key]),
  );
  return typeof copy.subject === "string" ? [path.join("."), ...nested] : nested;
}

const LINK = "https://hackos.example.com/open?a=1&b=2#token=sample";
const MULTILINE = `First <b>line</b> & "second"\nsame paragraph\n\n${LINK}\n\n[Do it](${LINK})\n123456`;

function sampleVars(): Record<string, unknown> {
  const names =
    "name,teamName,challengeName,roomName,senderName,message,applicationName,eventName,projectName,title,startsAtLabel,locationLine,topics,location,helperName,meetingLocation,actorName,email,otherEmail,keptEmail,removedEmail,eventDate,checkInTime,etaMinutes,expiresMinutes,items";
  const urls = "verifyUrl,resetUrl,claimUrl,deleteUrl,applicationUrl,mergeUrl,walletUrl,url";
  return {
    ...Object.fromEntries(names.split(",").map((key) => [key, `<${key}> & "co"`])),
    ...Object.fromEntries(urls.split(",").map((key) => [key, `${LINK}-${key}`])),
    pin: "250932",
    rejectionDetails: "Reason: <none>\n\n",
    decisionDetails: `[Confirm](https://hackos.example.com/applications/confirm#token=a)\n\n[Decline](https://hackos.example.com/applications/decline#token=a)`,
    confirmationDetails: MULTILINE,
    inviterName: "Ada <Example>",
    roleNames: ["Mentor", "Judge"],
    enterpriseName: "Example & Sons",
  };
}

const PAYLOADS: Record<string, EmailPayload> = {
  ...Object.fromEntries(
    templateNames(en.mail).map((template) => [template, { template, vars: sampleVars() }]),
  ),
  generic: { template: "generic", subject: 'Notice <1> & "2"', body: MULTILINE },
  unknown: { template: "not.a.template", subject: "Fallback", body: MULTILINE },
  "auth.invite without context": { template: "auth.invite", vars: { claimUrl: LINK } },
  "application.decision accepted": {
    template: "application.decision",
    vars: { ...sampleVars(), decision: "accepted" },
  },
  "event.reminder with ticket": {
    template: "event.reminder",
    vars: {
      ...sampleVars(),
      appleUrl: `${LINK}-apple`,
      googleUrl: `${LINK}-google`,
      ticketQr: true,
    },
  },
};

describe("transactional mail (H52)", () => {
  it.each(LANGS)("renders every template byte for byte as recorded (%s)", (language) => {
    const digests = Object.fromEntries(
      Object.entries(PAYLOADS).map(([name, payload]) => {
        const { subject, html, text } = renderEmailTemplate(payload, language);
        const bytes = JSON.stringify([subject, html, text]);
        return [name, createHash("sha256").update(bytes).digest("hex")];
      }),
    );
    expect(digests).toMatchSnapshot();
  });

  it("keeps the whole document readable in the snapshot", () => {
    expect(renderEmailTemplate(PAYLOADS.generic as EmailPayload, "en").html).toMatchSnapshot();
  });
});
