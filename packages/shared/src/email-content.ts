import type { EmailDocument } from "./email-document.js";

/** H52, #1420: what an organizer writes a campaign email in. */
export const EMAIL_CONTENT_FORMATS = ["markdown", "html"] as const;
export type EmailContentFormat = (typeof EMAIL_CONTENT_FORMATS)[number];

/** Characters of source. HTML gets more because pasted pages are mostly attributes. */
export const EMAIL_CONTENT_LENGTH: Record<EmailContentFormat, number> = {
  markdown: 20_000,
  html: 100_000,
};

/** What the email does not keep as it was written. `detail` is given in brackets. */
export const EMAIL_CONTENT_WARNINGS = {
  /** An element left out with everything inside it [its tag]. */
  ELEMENT_REMOVED: "element_removed",
  /** An attribute left out, such as a style or an event handler [its name]. */
  ATTRIBUTE_REMOVED: "attribute_removed",
  COMMENT_REMOVED: "comment_removed",
  /** The text stays, without the look or meaning of its element [its tag]. */
  FORMATTING_REMOVED: "formatting_removed",
  /** The cells stay as text, one line per row. */
  TABLE_FLATTENED: "table_flattened",
  /** An image left out because it has no alternative text [its address]. */
  IMAGE_WITHOUT_ALT: "image_without_alt",
  /** An image left out because of its address [the address]. */
  IMAGE_ADDRESS_UNSUPPORTED: "image_address_unsupported",
  /** The alternative text was cut to its limit [the start of the text]. */
  IMAGE_ALT_SHORTENED: "image_alt_shortened",
  /** The image stays, but no longer opens an address [the address]. */
  IMAGE_LINK_REMOVED: "image_link_removed",
  /** An image inside a list now follows it [its address]. */
  IMAGE_MOVED: "image_moved",
  /** The text stays, without its link [the address]. */
  LINK_UNSUPPORTED: "link_unsupported",
  /** A link alone in an HTML paragraph is now a button [its label]. */
  LINK_AS_BUTTON: "link_as_button",
  /** The heading has another level [its tag]. */
  HEADING_LEVEL_CHANGED: "heading_level_changed",
  /** Items of a list that was too deep, or had no parent item, moved to another level. */
  LIST_FLATTENED: "list_flattened",
  /** The list, or one of its items, asked for its own number; it counts from 1. */
  LIST_NUMBERING_CHANGED: "list_numbering_changed",
  /** Text written after a nested list now comes before it. */
  LIST_TEXT_MOVED: "list_text_moved",
} as const;
export type EmailContentWarningCode =
  (typeof EMAIL_CONTENT_WARNINGS)[keyof typeof EMAIL_CONTENT_WARNINGS];

export interface EmailContentWarning {
  code: EmailContentWarningCode;
  /** Taken from the source, so untrusted text: at most 80 characters, on one line. */
  detail?: string;
  /** How many times it happened. */
  count: number;
}

export interface EmailContent {
  document: EmailDocument;
  warnings: EmailContentWarning[];
}
