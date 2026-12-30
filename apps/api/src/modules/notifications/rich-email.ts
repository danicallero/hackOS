import {
  EMAIL_COLUMN_WIDTH,
  type EmailBlock,
  type EmailDocument,
  type EmailInline,
  type EmailList,
  type EmailText,
  emailDocumentSchema,
} from "@hackos/shared/email-document";
import type { Language } from "@hackos/shared/locale";
import { excerpt } from "../../lib/excerpt.js";
import { translateEmail } from "../../lib/i18n.js";
import { oneLine } from "./email-content/warnings.js";
import {
  brandWrapHtml,
  ctaButton,
  EMAIL_DISPLAY_FONT_STACK,
  EMAIL_INK,
  escapeHtml,
  type RenderedEmail,
  secondaryButton,
} from "./templates.js";

const HEADING_STYLES = {
  2: `font-family:${EMAIL_DISPLAY_FONT_STACK};font-size:22px;line-height:1.3;font-weight:400;margin:28px 0 12px;`,
  3: "font-size:17px;line-height:1.4;font-weight:600;margin:24px 0 8px;",
} as const;

function textHtml(run: EmailText): string {
  const text = escapeHtml(run.text);
  const italic = run.italic ? `<em>${text}</em>` : text;
  return run.bold ? `<strong>${italic}</strong>` : italic;
}

function inlineHtml(node: EmailInline): string {
  if (node.type === "break") return "<br/>";
  if (node.type === "text") return textHtml(node);
  return `<a href="${escapeHtml(node.href)}" target="_blank" rel="noopener" style="color:${EMAIL_INK};text-decoration:underline;">${node.content.map(textHtml).join("")}</a>`;
}

const contentHtml = (content: EmailInline[]) => content.map(inlineHtml).join("");

// Outlook ignores padding on lists, so the room for the markers is a margin.
function listHtml(list: EmailList, margin = "0 0 18px 24px"): string {
  const tag = list.ordered ? "ol" : "ul";
  const items = list.items.map((item) => {
    const nested = (item.lists ?? []).map((child) => listHtml(child, "6px 0 0 24px")).join("");
    return `<li style="margin:0 0 6px;">${contentHtml(item.content)}${nested}</li>`;
  });
  return `<${tag} style="margin:${margin};padding:0;">${items.join("")}</${tag}>`;
}

const paragraphHtml = (html: string) => `<p style="margin:0 0 18px;">${html}</p>`;

function blockHtml(block: EmailBlock): string {
  switch (block.type) {
    case "paragraph":
      return paragraphHtml(contentHtml(block.content));
    case "heading":
      return `<h${block.level} style="${HEADING_STYLES[block.level]}">${contentHtml(block.content)}</h${block.level}>`;
    case "list":
      return listHtml(block);
    case "image": {
      // Outlook reads the width attribute and ignores max-width; every other client scales down.
      const width = block.width ?? EMAIL_COLUMN_WIDTH;
      return paragraphHtml(
        `<img src="${escapeHtml(block.src)}" alt="${escapeHtml(block.alt)}" width="${width}" style="display:block;width:100%;max-width:${width}px;height:auto;border:0;outline:none;" />`,
      );
    }
    case "button":
      return ctaButton(block.href, block.label);
  }
}

function inlineText(node: EmailInline): string {
  if (node.type === "break") return "\n";
  if (node.type === "text") return node.text;
  const label = node.content.map((run) => run.text).join("");
  return node.href === label || node.href === `mailto:${label}` ? label : `${label} (${node.href})`;
}

const contentText = (content: EmailInline[]) => content.map(inlineText).join("");

function listText(list: EmailList): string {
  return list.items
    .map((item, index) => {
      const marker = list.ordered ? `${index + 1}. ` : "- ";
      const lines = [contentText(item.content), ...(item.lists ?? []).map(listText)].join("\n");
      return marker + lines.replaceAll("\n", `\n${" ".repeat(marker.length)}`);
    })
    .join("\n");
}

function blockText(block: EmailBlock): string {
  switch (block.type) {
    case "paragraph":
    case "heading":
      return contentText(block.content);
    case "list":
      return listText(block);
    case "image":
      return `[${block.alt}]`;
    case "button":
      return `${block.label}: ${block.href}`;
  }
}

/** What only one person's copy of an email has. */
export interface PersonalParts {
  /** A line before the body, such as "Hi Noa,". */
  greeting?: string;
  /** H15: where they give back their place at the event. */
  placeUrl?: string;
  /** H51: only in promotional email, never in mail about an account or the event. */
  unsubscribeUrl?: string;
}

export interface RichEmail extends PersonalParts {
  subject: string;
  /** Inbox preview line; the start of the text when absent. */
  preheader?: string;
  body: EmailDocument;
}

/**
 * H52, #1420. Throws when the body is not a valid document: it may come from storage, and an unsafe
 * address must not reach a recipient whatever wrote it. As in every other mail, `text` leaves the
 * footer to the sender.
 */
export function renderRichEmail(email: RichEmail, language: Language): RenderedEmail {
  const { blocks } = emailDocumentSchema.parse(email.body);
  const body = blocks.map(blockText).join("\n\n");
  const greeting = oneLine(email.greeting ?? "").trim();
  const { unsubscribeUrl, placeUrl } = email;
  const place = translateEmail("mail.place.text", language, {});
  const release = translateEmail("mail.place.release", language, {});
  const unsubscribe = translateEmail("mail.unsubscribe", language, {});
  const html = brandWrapHtml(
    email.subject,
    [
      ...(greeting ? [paragraphHtml(escapeHtml(greeting))] : []),
      ...blocks.map(blockHtml),
      ...(placeUrl ? [paragraphHtml(escapeHtml(place)), secondaryButton(placeUrl, release)] : []),
    ].join("\n"),
    email.preheader ?? excerpt(body),
    language,
    email.subject,
    unsubscribeUrl &&
      `<div style="margin-top:12px;"><a href="${escapeHtml(unsubscribeUrl)}" target="_blank" rel="noopener" style="color:inherit;text-decoration:underline;">${escapeHtml(unsubscribe)}</a></div>`,
  );
  const text = [
    greeting,
    body,
    placeUrl && `${place}\n\n${release}: ${placeUrl}`,
    unsubscribeUrl && `${unsubscribe}: ${unsubscribeUrl}`,
  ];
  return { subject: email.subject, html, text: text.filter(Boolean).join("\n\n") };
}
