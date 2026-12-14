import { LANGS, type Language } from "@hackos/shared/locale";
import { config } from "../../config.js";
import { emailTemplateExists, translateEmail } from "../../lib/i18n.js";

/**
 * Email template registry (H52). Every outbox row for channel=email carries
 * `payload = { template: string, vars?: Record<string, unknown>, subject?,
 * body? }`. Other modules enqueue by naming a template + vars; they never
 * build HTML themselves. Templates live as i18next resources in
 * packages/shared/locales/*\/email.json, keyed by name under `mail.`/
 * `push.`, each with subject/body (or title/body) per language (en | es |
 * gl — H7 i18n). `payload.vars.language` is NOT the source of truth: the
 * dispatcher always resolves language from `users.language`, falling back
 * to "en" (plan/07 §2 i18n).
 *
 * Unknown template names fall back to `generic`, which renders the caller's
 * payload.subject/payload.body. Without either, the dispatcher parks the row
 * (`hasRenderableContent`).
 */

export type { Language };

const SUPPORTED_LANGUAGES: Language[] = LANGS;

export function normalizeLanguage(lang: string | null | undefined): Language {
  return SUPPORTED_LANGUAGES.includes(lang as Language) ? (lang as Language) : "en";
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export interface RenderedPush {
  title: string;
  body: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Where recipients write to: the configured Reply-To, else the organizers' address. */
function contactEmail(): string {
  return config.MAIL_REPLY_TO || "hackudc@gpul.org";
}

/** The automated-message footer in `language`, shared by the HTML and plain-text parts. */
export function renderEmailFooter(language: Language): string {
  return translateEmail("mail.footer", language, { contactEmail: contactEmail() });
}

function footerTextToHtml(text: string): string {
  const address = contactEmail();
  return escapeHtml(text)
    .replace(/\n/g, "<br/>")
    .replace(
      escapeHtml(address),
      `<a href="mailto:${escapeHtml(address)}" style="color:inherit;text-decoration:underline;">${escapeHtml(address)}</a>`,
    );
}

// H52: email-safe values follow the brand rulebook (hackudc.com/en/brand):
// cream is the default surface and ink the default text; ink is also the
// primary action; red stays an accent. One flat surface per scheme, no cards,
// bands or gradients. Inline hex values work without CSS variables.
const EMAIL_BRAND_NAME = "hackOS";
const EMAIL_INK = "#030846";
const EMAIL_CREAM = "#FAFAFA";
const EMAIL_MUTED_TEXT = "#484C78"; // ink 72% on cream: secondary text
const EMAIL_HAIRLINE = "#DCDDE4"; // ink 12% on cream: dividers and frames
const EMAIL_COLUMN_WIDTH = 520;
const EMAIL_BUTTON_RADIUS = 8;

// H52: reuse the edition's self-hosted display face where email clients allow
// webfonts. Body text uses Inter when available and email-safe sans fallbacks.
const EMAIL_FONT_FACES = `
      @font-face { font-family:'Arvo'; font-style:normal; font-weight:400; font-display:swap; src:url(${escapeHtml(`${config.WEB_URL}/fonts/hackudc-2027/arvo-regular.woff2`)}) format('woff2'); }`;
const EMAIL_FONT_STACK =
  "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const EMAIL_DISPLAY_FONT_STACK = "'Arvo',Georgia,'Times New Roman',serif";
const EMAIL_MONO_FONT_STACK =
  "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";

// Dark mode is a neutral near-black, not navy: cream logo and cream text on
// black is a sanctioned pairing, and the action inverts to a cream button.
const EMAIL_DARK_BG = "#0E0F11";
const EMAIL_DARK_TEXT = EMAIL_CREAM;
const EMAIL_DARK_MUTED = "#A7A9B3";
const EMAIL_DARK_HAIRLINE = "#2B2D33";

// H52: the navy logo is the default mark on cream; the cream one replaces it
// for dark mode. The swap uses prefers-color-scheme plus Outlook.com's
// dark-mode attributes; a client that darkens the page without telling the
// email keeps the navy mark, which the red one used to get wrong. PNG exports
// of the supplied SVGs keep it email-compatible.
function headerMarkup(): string {
  const imageStyle = "display:block;width:176px;max-width:100%;height:auto;border:0;outline:none;";
  return `<img class="email-logo-light" src="${escapeHtml(`${config.WEB_URL}/email/hackudc-2027-navy.png`)}" alt="HackUDC 2027" width="176" style="${imageStyle}" />
                <!--[if !mso]><!-->
                <div class="email-logo-dark" style="display:none;max-height:0;overflow:hidden;mso-hide:all;">
                  <img src="${escapeHtml(`${config.WEB_URL}/email/hackudc-2027-dark.png`)}" alt="HackUDC 2027" width="176" style="${imageStyle}" />
                </div>
                <!--<![endif]-->`;
}

/** First ~140 chars of the plain-text body, shown by inbox clients next to the subject. */
function derivePreheader(plainText: string): string {
  const flat = plainText.replace(/\s+/g, " ").trim();
  return flat.length > 140 ? `${flat.slice(0, 139)}…` : flat;
}

function brandWrapHtml(
  subject: string,
  bodyHtml: string,
  preheader: string,
  language: Language,
  heading: string,
): string {
  return `<!doctype html>
<html lang="${language}">
  <head>
    <meta charset="utf-8" />
    <title>${escapeHtml(subject)}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="x-apple-disable-message-reformatting" />
    <meta name="color-scheme" content="light dark" />
    <meta name="supported-color-schemes" content="light dark" />
    <meta name="format-detection" content="telephone=no, date=no, address=no, email=no, url=no" />
    <style>
      :root { color-scheme: light dark; supported-color-schemes: light dark; }
      ${EMAIL_FONT_FACES}
      body { margin:0; padding:0; width:100% !important; }
      table { border-collapse:collapse; border-spacing:0; }
      a { color:${EMAIL_INK}; }
      .email-body a { word-break:break-word; }
      @media (prefers-color-scheme: dark) {
        body, .email-page { background:${EMAIL_DARK_BG} !important; }
        .email-logo-light { display:none !important; }
        .email-logo-dark { display:block !important; max-height:none !important; overflow:visible !important; }
        .email-text, .email-title, .email-body a { color:${EMAIL_DARK_TEXT} !important; }
        .email-muted, .email-muted a { color:${EMAIL_DARK_MUTED} !important; }
        .email-rule { border-color:${EMAIL_DARK_HAIRLINE} !important; }
        .email-btn td, .email-btn a { background:${EMAIL_CREAM} !important; color:${EMAIL_INK} !important; }
        .email-btn-secondary td { border-color:${EMAIL_DARK_HAIRLINE} !important; }
        .email-btn-secondary a { color:${EMAIL_DARK_TEXT} !important; }
        .email-code { border-color:${EMAIL_DARK_HAIRLINE} !important; color:${EMAIL_DARK_TEXT} !important; }
      }
      [data-ogsc] .email-logo-light { display:none !important; }
      [data-ogsc] .email-logo-dark { display:block !important; max-height:none !important; overflow:visible !important; }
      @media only screen and (max-width:600px) {
        .email-pad { padding:32px 24px !important; }
        .email-title { font-size:25px !important; }
        .email-btn, .email-btn-secondary { width:100% !important; }
        .email-btn a, .email-btn-secondary a { display:block !important; text-align:center !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;background:${EMAIL_CREAM};font-family:${EMAIL_FONT_STACK};-webkit-text-size-adjust:100%;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(preheader)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="email-page" style="background:${EMAIL_CREAM};">
      <tr>
        <td align="center" class="email-pad" style="padding:48px 24px;">
          <table role="presentation" width="${EMAIL_COLUMN_WIDTH}" cellpadding="0" cellspacing="0" style="width:100%;max-width:${EMAIL_COLUMN_WIDTH}px;">
            <tr>
              <td align="left" style="padding:0 0 40px;">
                ${headerMarkup()}
              </td>
            </tr>
            <tr>
              <td class="email-body email-text" style="color:${EMAIL_INK};font-size:16px;line-height:1.65;word-break:break-word;text-align:left;">
                <h1 class="email-title" style="font-family:${EMAIL_DISPLAY_FONT_STACK};font-size:28px;line-height:1.2;font-weight:400;margin:0 0 24px;color:${EMAIL_INK};">${escapeHtml(heading)}</h1>
                ${bodyHtml}
              </td>
            </tr>
            <tr>
              <td class="email-rule email-muted" style="padding:24px 0 0;border-top:1px solid ${EMAIL_HAIRLINE};color:${EMAIL_MUTED_TEXT};font-size:13px;line-height:1.6;text-align:left;">
                <div style="font-weight:600;margin-bottom:4px;">${EMAIL_BRAND_NAME}</div>
                <div>${footerTextToHtml(renderEmailFooter(language))}</div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

// A whole line that is exactly a bare URL, or a [Label](url) markdown link.
const BARE_URL_LINE = /^(https?:\/\/\S+)$/;
const LABELED_LINK_LINE = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/;

function ctaButton(url: string, label: string): string {
  // H15/H52: declining remains a secondary action beside confirmation.
  if (/^https?:\/\/[^/?#]+\/applications\/decline(?:[?#]|$)/.test(url)) {
    return `<table role="presentation" cellpadding="0" cellspacing="0" class="email-btn-secondary" style="margin:8px 0 28px;max-width:100%;">
  <tr><td style="border:1px solid ${EMAIL_HAIRLINE};border-radius:${EMAIL_BUTTON_RADIUS}px;">
    <a href="${escapeHtml(url)}" target="_blank" rel="noopener" style="display:inline-block;padding:13px 22px;line-height:1.4;color:${EMAIL_INK};font-size:15px;font-weight:600;text-decoration:none;border-radius:${EMAIL_BUTTON_RADIUS}px;">${escapeHtml(label)}</a>
  </td></tr>
</table>`;
  }
  return `<table role="presentation" cellpadding="0" cellspacing="0" class="email-btn" style="margin:8px 0 28px;max-width:100%;">
  <tr><td bgcolor="${EMAIL_INK}" style="border-radius:${EMAIL_BUTTON_RADIUS}px;background:${EMAIL_INK};">
    <a href="${escapeHtml(url)}" target="_blank" rel="noopener" style="display:inline-block;padding:13px 22px;line-height:1.4;color:${EMAIL_CREAM};font-size:15px;font-weight:600;text-decoration:none;border-radius:${EMAIL_BUTTON_RADIUS}px;">${escapeHtml(label)}</a>
  </td></tr>
</table>`;
}

// A line that is only a short numeric code (security PIN) reads as a code, not a sentence.
const CODE_LINE = /^\d{4,8}$/;

function codeBlock(code: string): string {
  return `<p style="margin:4px 0 24px;"><span class="email-code" style="display:inline-block;padding:14px 20px;border:1px solid ${EMAIL_HAIRLINE};border-radius:${EMAIL_BUTTON_RADIUS}px;font-family:${EMAIL_MONO_FONT_STACK};font-size:28px;line-height:1;font-weight:600;letter-spacing:0.28em;color:${EMAIL_INK};">${escapeHtml(code)}</span></p>`;
}

/**
 * Renders the plain-text body to email-safe HTML. Paragraphs are split on blank
 * lines. A line that is a bare URL or a `[Label](url)` markdown link becomes a
 * tappable CTA button (raw wrapping URLs looked terrible on phones); everything
 * else is escaped text with `<br/>` for soft line breaks.
 */
type WalletLinks = {
  appleUrl: unknown;
  googleUrl: unknown;
  language: Language;
  ticketQr: boolean;
};

function walletBrandOf(wallet: WalletLinks | undefined, url: string): "apple" | "google" | null {
  if (!wallet) return null;
  if (url === wallet.appleUrl) return "apple";
  return url === wallet.googleUrl ? "google" : null;
}

function ticketQrImage(language: Language): string {
  const alt = escapeHtml(translateEmail("mail.event.reminder.ticketAlt", language, {}));
  return `<div style="margin:24px 0;text-align:center;"><img src="cid:event-ticket@hackos" alt="${alt}" width="240" height="240" style="display:block;margin:0 auto;width:240px;max-width:100%;height:auto;border:0;background:#ffffff;" /></div>`;
}

function walletBadge(
  brand: "apple" | "google",
  label: string,
  url: string,
  language: Language,
): string {
  const locale = language === "en" ? "en" : "es";
  const asset = brand === "apple" ? "apple-wallet-badge" : "google-wallet-button";
  // H28/H52: preserve the official Wallet artwork used by /wallet.
  // PNG exports of those SVGs work in email clients without SVG support.
  const enOrEs = locale === "en" ? 127 : 151;
  const width = brand === "google" ? 227 : enOrEs;
  return `<p style="margin:16px 0;"><a href="${escapeHtml(url)}" target="_blank" rel="noopener" style="display:inline-block;"><img src="${escapeHtml(`${config.WEB_URL}/wallet-badges/${asset}-${locale}.png`)}" alt="${escapeHtml(label)}" width="${width}" height="40" style="display:block;width:${width}px;max-width:100%;height:auto;border:0;" /></a></p>`;
}

function renderLabeledLine(
  label: string,
  url: string,
  wallet: WalletLinks | undefined,
  ticket: { rendered: boolean },
): string {
  const brand = walletBrandOf(wallet, url);
  if (!brand || !wallet) return ctaButton(url, label);
  let out = "";
  if (wallet.ticketQr && !ticket.rendered) {
    out += ticketQrImage(wallet.language);
    ticket.rendered = true;
  }
  return out + walletBadge(brand, label, url, wallet.language);
}

function renderParagraph(
  para: string,
  wallet: WalletLinks | undefined,
  ticket: { rendered: boolean },
): string {
  let out = "";
  let buffer: string[] = [];
  const flush = () => {
    if (buffer.length === 0) return;
    out += `<p style="margin:0 0 18px;">${buffer.join("<br/>")}</p>`;
    buffer = [];
  };
  for (const rawLine of para.split("\n")) {
    const line = rawLine.trim();
    const labeled = line.match(LABELED_LINK_LINE);
    const bare = line.match(BARE_URL_LINE);
    if (CODE_LINE.test(line)) {
      flush();
      out += codeBlock(line);
    } else if (labeled) {
      flush();
      out += renderLabeledLine(labeled[1] as string, labeled[2] as string, wallet, ticket);
    } else if (bare) {
      flush();
      out += ctaButton(bare[1] as string, bare[1] as string);
    } else {
      buffer.push(escapeHtml(rawLine));
    }
  }
  flush();
  return out;
}

function renderBodyHtml(text: string, wallet?: WalletLinks): string {
  const ticket = { rendered: false };
  return text
    .split(/\n\n+/)
    .map((para) => renderParagraph(para, wallet, ticket))
    .join("\n");
}

/** Strips `[Label](url)` markdown links to `Label: url` for the plain-text part. */
function bodyToPlainText(text: string): string {
  return text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1: $2");
}

export interface EmailPayload {
  template?: string;
  vars?: Record<string, unknown>;
  /** Only consulted by the `generic` fallback when no registered template matches. */
  subject?: string;
  body?: string;
  /**
   * Destination override (H1/H10 flows). When set, email is delivered here
   * instead of users.email, such as an invite to an address not yet linked to
   * the user row. Ignored by non-email channels.
   */
  recipient?: string;
  /**
   * Language override. When set, wins over users.language for THIS message —
   * useful when the user row's language isn't the right one for the flow
   * (e.g. an invite before the recipient has chosen a language). Unsupported
   * values fall back to en, same as users.language.
   */
  language?: string;
}

/** True when the channel has a registered template or caller-written text to send. */
export function hasRenderableContent(payload: EmailPayload, channel: "email" | "push"): boolean {
  if (typeof payload.subject === "string" || typeof payload.body === "string") return true;
  const { template } = payload;
  if (!template) return false;
  return (
    template === "generic" ||
    emailTemplateExists(`mail.${template}.subject`, "en") ||
    (channel === "push" && emailTemplateExists(`push.${template}.title`, "en"))
  );
}

function resolveTemplateName(payload: EmailPayload, language: Language): string {
  const templateName =
    payload.template && emailTemplateExists(`mail.${payload.template}.subject`, language)
      ? payload.template
      : "generic";
  // H14/H52: complete localized sentences keep internal decision keys out of copy,
  // including decisions already queued with the original template name.
  const decision = payload.vars?.decision;
  if (
    templateName === "application.decision" &&
    (decision === "accepted" || decision === "rejected")
  ) {
    return `${templateName}.${decision}`;
  }
  return templateName;
}

function inviteVars(vars: Record<string, unknown>, language: Language): Record<string, unknown> {
  const roleNames = Array.isArray(vars.roleNames)
    ? vars.roleNames.filter((name) => typeof name === "string")
    : [];
  const roleKey = roleNames.length === 1 ? "role" : "roles";
  const roleLine =
    roleNames.length > 0
      ? translateEmail(`mail.auth.invite.${roleKey}`, language, { roleNames: roleNames.join(", ") })
      : "";
  const enterpriseLine = vars.enterpriseName
    ? translateEmail("mail.auth.invite.enterprise", language, {
        enterpriseName: vars.enterpriseName,
      })
    : "";
  return {
    inviterName: vars.inviterName || translateEmail("mail.auth.invite.organizers", language, {}),
    accountAccess: [roleLine, enterpriseLine].filter(Boolean).join("\n\n"),
  };
}

function eventReminderWallet(payload: EmailPayload, language: Language): WalletLinks {
  return {
    appleUrl: payload.vars?.appleUrl,
    googleUrl: payload.vars?.googleUrl,
    language,
    ticketQr: payload.vars?.ticketQr === true,
  };
}

/** Renders subject/html/text for a template + language. Never throws — unknown template = generic. */
export function renderEmailTemplate(payload: EmailPayload, language: Language): RenderedEmail {
  const templateName = resolveTemplateName(payload, language);
  const vars: Record<string, unknown> = {
    subject: payload.subject ?? "hackOS notification",
    body: payload.body ?? "",
    fromAddress: config.MAIL_FROM_ADDRESS,
    eventName: config.APPLE_PASS_ORGANIZATION,
    // Decisions queued before the optional rejection reason existed omit it.
    rejectionDetails: "",
    ...payload.vars,
  };
  if (templateName === "auth.invite") Object.assign(vars, inviteVars(vars, language));
  if (templateName === "project.invite") {
    vars.projectUrl = new URL("/my-project", config.WEB_URL).toString();
  }
  const subject = translateEmail(`mail.${templateName}.subject`, language, vars);
  const heading = emailTemplateExists(`mail.${templateName}.heading`, language)
    ? translateEmail(`mail.${templateName}.heading`, language, vars)
    : subject;
  const rendered = translateEmail(`mail.${templateName}.body`, language, vars);
  const text = bodyToPlainText(rendered);
  const html = brandWrapHtml(
    subject,
    renderBodyHtml(
      rendered,
      templateName === "event.reminder" ? eventReminderWallet(payload, language) : undefined,
    ),
    derivePreheader(text),
    language,
    heading,
  );
  return { subject, html, text };
}

/** Uses action-first push copy when defined, otherwise preserves the email rendering. */
export function renderPushTemplate(payload: EmailPayload, language: Language): RenderedPush {
  const exists =
    payload.template && emailTemplateExists(`push.${payload.template}.title`, language);
  if (!exists) {
    const rendered = renderEmailTemplate(payload, language);
    return { title: rendered.subject, body: rendered.text };
  }

  const templateName = payload.template as string;
  const vars = payload.vars ?? {};
  return {
    title: translateEmail(`push.${templateName}.title`, language, vars),
    body: translateEmail(`push.${templateName}.body`, language, vars),
  };
}
