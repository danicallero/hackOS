import { createHash } from "node:crypto";
import { LANGS } from "@hackos/shared/locale";
import { describe, expect, it, vi } from "vitest";
import {
  type EmailPayload,
  renderEmailTemplate,
} from "../../src/modules/notifications/templates.js";

/**
 * H52, #1420: campaigns share the wrapper, so a change made for them must not move a byte of the
 * mail people already receive. The notices bring their own words, so new copy in a template does not
 * touch the record. After an intended theme change, run this file with `-u`.
 */

vi.hoisted(() => {
  process.env.WEB_URL = "https://hackos.example.com";
  process.env.MAIL_REPLY_TO = "help@example.com";
  process.env.MAIL_FROM_ADDRESS = "notices@example.com";
  process.env.APPLE_PASS_ORGANIZATION = "Example Event";
});

const LINK = "https://hackos.example.com/open?a=1&b=2#token=sample";
const MULTILINE = `First <b>line</b> & "second"\nsame paragraph\n\n${LINK}\n\n[Do it](${LINK})\n\n[Decline](https://hackos.example.com/applications/decline#token=a)\n123456`;

const PAYLOADS: Record<string, EmailPayload> = {
  generic: { template: "generic", subject: 'Notice <1> & "2"', body: MULTILINE },
  unknown: { template: "not.a.template", subject: "Fallback", body: MULTILINE },
};

describe("transactional mail (H52)", () => {
  it.each(LANGS)("wraps a notice byte for byte as recorded (%s)", (language) => {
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
