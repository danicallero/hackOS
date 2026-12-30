import { EMAIL_COLUMN_WIDTH } from "@hackos/shared/email-document";
import { LANGS, type Language } from "@hackos/shared/locale";
import { config } from "../../config.js";
import { excerpt } from "../../lib/excerpt.js";
import { emailTemplateExists, translateEmail, translateErrorCode } from "../../lib/i18n.js";

/**
 * H52. `payload.vars` never chooses the language: it is `payload.language` when set, else
 * `users.language`, else "en" (docs/product/rules.md §2).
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

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function contactEmail(): string {
  return config.MAIL_REPLY_TO || "hackudc@gpul.org";
}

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
export const EMAIL_INK = "#030846";
const EMAIL_CREAM = "#FAFAFA";
const EMAIL_MUTED_TEXT = "#484C78"; // ink 72% on cream: secondary text
const EMAIL_HAIRLINE = "#DCDDE4"; // ink 12% on cream: dividers and frames
const EMAIL_BUTTON_RADIUS = 8;

// H52: reuse the edition's self-hosted display face where email clients allow
// webfonts. Body text uses Inter when available and email-safe sans fallbacks.
const EMAIL_FONT_FACES = `
      @font-face { font-family:'Arvo'; font-style:normal; font-weight:400; font-display:swap; src:url(${escapeHtml(`${config.WEB_URL}/fonts/hackudc-2027/arvo-regular.woff2`)}) format('woff2'); }`;
const EMAIL_FONT_STACK =
  "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
export const EMAIL_DISPLAY_FONT_STACK = "'Arvo',Georgia,'Times New Roman',serif";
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

export function brandWrapHtml(
  subject: string,
  bodyHtml: string,
  preheader: string,
  language: Language,
  heading: string,
  footerLinkHtml = "",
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
                <div>${footerTextToHtml(renderEmailFooter(language))}</div>${footerLinkHtml}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

// A whole line that is a bare URL or a [Label](url) link.
const BARE_URL_LINE = /^(https?:\/\/\S+)$/;
const LABELED_LINK_LINE = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/;

export function secondaryButton(url: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" class="email-btn-secondary" style="margin:8px 0 28px;max-width:100%;">
  <tr><td style="border:1px solid ${EMAIL_HAIRLINE};border-radius:${EMAIL_BUTTON_RADIUS}px;">
    <a href="${escapeHtml(url)}" target="_blank" rel="noopener" style="display:inline-block;padding:13px 22px;line-height:1.4;color:${EMAIL_INK};font-size:15px;font-weight:600;text-decoration:none;border-radius:${EMAIL_BUTTON_RADIUS}px;">${escapeHtml(label)}</a>
  </td></tr>
</table>`;
}

export function ctaButton(url: string, label: string): string {
  // H15/H52: declining remains a secondary action beside confirmation.
  if (/^https?:\/\/[^/?#]+\/applications\/decline(?:[?#]|$)/.test(url)) {
    return secondaryButton(url, label);
  }
  return `<table role="presentation" cellpadding="0" cellspacing="0" class="email-btn" style="margin:8px 0 28px;max-width:100%;">
  <tr><td bgcolor="${EMAIL_INK}" style="border-radius:${EMAIL_BUTTON_RADIUS}px;background:${EMAIL_INK};">
    <a href="${escapeHtml(url)}" target="_blank" rel="noopener" style="display:inline-block;padding:13px 22px;line-height:1.4;color:${EMAIL_CREAM};font-size:15px;font-weight:600;text-decoration:none;border-radius:${EMAIL_BUTTON_RADIUS}px;">${escapeHtml(label)}</a>
  </td></tr>
</table>`;
}

const CODE_LINE = /^\d{4,8}$/;

function codeBlock(code: string): string {
  return `<p style="margin:4px 0 24px;"><span class="email-code" style="display:inline-block;padding:14px 20px;border:1px solid ${EMAIL_HAIRLINE};border-radius:${EMAIL_BUTTON_RADIUS}px;font-family:${EMAIL_MONO_FONT_STACK};font-size:28px;line-height:1;font-weight:600;letter-spacing:0.28em;color:${EMAIL_INK};">${escapeHtml(code)}</span></p>`;
}

/** URL lines become buttons because wrapped raw URLs are unreadable on phones. */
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

const LABELED_LINK = /\[([^[\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

export interface EmailPayload {
  template?: string;
  vars?: Record<string, unknown>;
  /** Only used by the `generic` fallback. */
  subject?: string;
  body?: string;
  /** H1/H10: e.g. an invite to an address not yet on the user row. Email only. */
  recipient?: string;
  /** Wins over users.language, e.g. an invite before the recipient chose one. */
  language?: string;
}

export function hasRenderableContent(payload: EmailPayload, channel: "email" | "push"): boolean {
  if (typeof payload.subject === "string" || typeof payload.body === "string") return true;
  const { template } = payload;
  if (!template) return false;
  return channel === "push"
    ? pushTemplateOf(payload, "en") !== null
    : template === "generic" || emailTemplateExists(`mail.${template}.subject`, "en");
}

/** H14/H52: whole localized sentences per decision keep its internal key out of the copy. */
function templateOf({ template, vars }: EmailPayload): string | undefined {
  const decided = vars?.decision === "accepted" || vars?.decision === "rejected";
  return template === "application.decision" && decided ? `${template}.${vars.decision}` : template;
}

/** `etaMinutes` chooses between the texts for one minute and for several (H38). */
function textVars(vars: Record<string, unknown> = {}, language: Language): Record<string, unknown> {
  return {
    ...vars,
    ...(vars.etaMinutes !== undefined && { count: Math.max(1, Number(vars.etaMinutes)) }),
    ...(typeof vars.reasonCode === "string" && {
      reason: translateErrorCode(vars.reasonCode, language),
    }),
  };
}

function emailTemplateOf(payload: EmailPayload, language: Language): string {
  const template = templateOf(payload);
  return template && emailTemplateExists(`mail.${template}.subject`, language)
    ? template
    : "generic";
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

/** Never throws: an unknown template renders as generic. */
export function renderEmailTemplate(payload: EmailPayload, language: Language): RenderedEmail {
  const templateName = emailTemplateOf(payload, language);
  const vars: Record<string, unknown> = {
    subject: payload.subject ?? "hackOS notification",
    body: payload.body ?? "",
    fromAddress: config.MAIL_FROM_ADDRESS,
    eventName: config.APPLE_PASS_ORGANIZATION,
    // Decisions queued before the optional rejection reason existed omit it.
    rejectionDetails: "",
    ...textVars(payload.vars, language),
  };
  if (templateName === "auth.invite") Object.assign(vars, inviteVars(vars, language));
  if (templateName === "project.invite") {
    vars.projectUrl = new URL("/my-project", config.WEB_URL).toString();
  }
  const subject = translateEmail(`mail.${templateName}.subject`, language, vars);
  const heading = emailTemplateExists(`mail.${templateName}.heading`, language)
    ? translateEmail(`mail.${templateName}.heading`, language, vars)
    : subject;
  const rendered = translateEmail(`mail.${templateName}.body`, language, vars).trim();
  const text = rendered.replace(LABELED_LINK, "$1: $2");
  const html = brandWrapHtml(
    subject,
    renderBodyHtml(
      rendered,
      templateName === "event.reminder" ? eventReminderWallet(payload, language) : undefined,
    ),
    excerpt(text),
    language,
    heading,
  );
  return { subject, html, text };
}

function pushTemplateOf(payload: EmailPayload, language: Language): string | null {
  const template = templateOf(payload);
  return template && emailTemplateExists(`push.${template}.title`, language) ? template : null;
}

/** H50: also the text of the inbox. An email's greeting and links have no place in either. */
export function renderPushTemplate(payload: EmailPayload, language: Language): RenderedPush {
  const template = pushTemplateOf(payload, language);
  if (template) {
    const vars = textVars(payload.vars, language);
    return {
      title: translateEmail(`push.${template}.title`, language, vars),
      body: translateEmail(`push.${template}.body`, language, vars).trim(),
    };
  }
  if (typeof payload.subject !== "string" && typeof payload.body !== "string") {
    throw new Error(`The notice "${payload.template}" has no short text`);
  }
  return {
    title: payload.subject ?? "hackOS notification",
    body: (payload.body ?? "").replace(LABELED_LINK, "$1"),
  };
}
