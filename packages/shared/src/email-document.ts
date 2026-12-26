import { z } from "zod";

/** H52, #1420: the text column of the email wrapper, in CSS pixels. */
export const EMAIL_COLUMN_WIDTH = 520;

export const EMAIL_DOCUMENT_LIMITS = {
  blocks: 100,
  inlinesPerBlock: 200,
  itemsPerList: 100,
  listsPerItem: 5,
  listDepth: 3,
  textLength: 5000,
  altLength: 250,
  buttonLabelLength: 80,
  urlLength: 2048,
  /** Whole document as JSON: Gmail cuts messages whose HTML goes over about 102 KB. */
  documentLength: 40_000,
} as const;

const LIMITS = EMAIL_DOCUMENT_LIMITS;

const REFUSED_IN_TEXT = /[\p{Cc}\p{Cs}]/u;
// The URL parser drops tabs and line breaks silently, so what it reads is not what would be sent.
const REFUSED_IN_URL = /[\s\p{Cc}\p{Cf}\p{Cs}\\]/u;
const WEB_URL = /^https?:\/\/[^/]/i;
const MAILTO_URL = /^mailto:[^@?]+@[^@?]+(?:\?|$)/i;

function isAbsoluteUrl(value: string): boolean {
  if (REFUSED_IN_URL.test(value) || !URL.canParse(value)) return false;
  const { username, password } = new URL(value);
  return username === "" && password === "";
}

const isWebUrl = (value: string) => WEB_URL.test(value) && isAbsoluteUrl(value);
const isLinkUrl = (value: string) =>
  isWebUrl(value) || (MAILTO_URL.test(value) && isAbsoluteUrl(value));

/** Line breaks are their own node, so no field can add a line to the plain-text part. */
const singleLine = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => !REFUSED_IN_TEXT.test(value), "Control characters are not allowed");
const visibleLine = (max: number) =>
  singleLine(max).refine((value) => value.trim() !== "", "Must not be blank");

export const emailLinkUrlSchema = z
  .string()
  .max(LIMITS.urlLength)
  .refine(isLinkUrl, "Must be an absolute http, https or mailto URL");
export const emailImageUrlSchema = z
  .string()
  .max(LIMITS.urlLength)
  .refine(isWebUrl, "Must be an absolute http or https URL");

const textSchema = z.strictObject({
  type: z.literal("text"),
  text: singleLine(LIMITS.textLength),
  bold: z.boolean().optional(),
  italic: z.boolean().optional(),
});
export type EmailText = z.infer<typeof textSchema>;

const linkSchema = z.strictObject({
  type: z.literal("link"),
  href: emailLinkUrlSchema,
  content: z
    .array(textSchema)
    .min(1)
    .max(LIMITS.inlinesPerBlock)
    .refine((runs) => runs.some((run) => run.text.trim() !== ""), "A link needs visible text"),
});
const breakSchema = z.strictObject({ type: z.literal("break") });

const inlineSchema = z.discriminatedUnion("type", [textSchema, linkSchema, breakSchema]);
export type EmailInline = z.infer<typeof inlineSchema>;

const hasVisibleText = (content: EmailInline[]) =>
  content.some((node) => node.type === "link" || (node.type === "text" && node.text.trim() !== ""));

const contentSchema = z
  .array(inlineSchema)
  .min(1)
  .max(LIMITS.inlinesPerBlock)
  .refine(hasVisibleText, "Must contain visible text");

const listOf = <Item extends z.ZodType>(item: Item) =>
  z.strictObject({
    type: z.literal("list"),
    ordered: z.boolean(),
    items: z.array(item).min(1).max(LIMITS.itemsPerList),
  });
const itemSchema = z.strictObject({ content: contentSchema });
const itemWith = <List extends z.ZodType>(list: List) =>
  itemSchema.extend({ lists: z.array(list).min(1).max(LIMITS.listsPerItem).optional() });

// Spelled out level by level: a recursive schema would follow hostile nesting until the stack ends.
const thirdLevelList = listOf(itemSchema);
const secondLevelList = listOf(itemWith(thirdLevelList));
const listSchema = listOf(itemWith(secondLevelList));

export interface EmailList {
  type: "list";
  ordered: boolean;
  items: { content: EmailInline[]; lists?: EmailList[] }[];
}

const blockSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("paragraph"), content: contentSchema }),
  // The subject is the message's only first-level heading.
  z.strictObject({
    type: z.literal("heading"),
    level: z.union([z.literal(2), z.literal(3)]),
    content: contentSchema,
  }),
  listSchema,
  z.strictObject({
    type: z.literal("image"),
    src: emailImageUrlSchema,
    alt: visibleLine(LIMITS.altLength),
    /** Displayed width; the whole column when absent. */
    width: z.number().int().min(1).max(EMAIL_COLUMN_WIDTH).optional(),
  }),
  z.strictObject({
    type: z.literal("button"),
    label: visibleLine(LIMITS.buttonLabelLength),
    href: emailLinkUrlSchema,
  }),
]);
export type EmailBlock = z.infer<typeof blockSchema>;

/**
 * H52, #1420: body of a campaign email. It carries meaning only, never HTML or styles; the wrapper
 * decides how each block looks.
 */
export const emailDocumentSchema = z
  .strictObject({ blocks: z.array(blockSchema).min(1).max(LIMITS.blocks) })
  .refine(
    (document) => JSON.stringify(document).length <= LIMITS.documentLength,
    "The document is too long",
  );
export type EmailDocument = z.infer<typeof emailDocumentSchema>;
