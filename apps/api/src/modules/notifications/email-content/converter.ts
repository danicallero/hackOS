import { type EmailContentFormat, EMAIL_CONTENT_WARNINGS as W } from "@hackos/shared/email-content";
import {
  EMAIL_COLUMN_WIDTH,
  EMAIL_DOCUMENT_LIMITS,
  type EmailList,
  emailImageUrlSchema,
  emailLinkUrlSchema,
} from "@hackos/shared/email-document";
import type { HtmlElement, HtmlNode } from "./html.js";
import { cut, type TextStyle } from "./inline.js";
import { type Context, DocumentSink, type EmailImage, ItemSink, type Sink } from "./sinks.js";
import { writtenStyle } from "./style.js";
import { oneLine, Warnings } from "./warnings.js";

export type ImageAddress = (written: string) => string | null;
type Visit = (element: HtmlElement, sink: Sink, context: Context) => void;

/** Left out with everything inside: their text is code, a control's value or a fallback. */
const REMOVED = new Set(
  "applet area audio base canvas datalist embed frame frameset iframe input link map math meta meter noembed noframes noscript object option optgroup param plaintext progress script select style svg template textarea title video xmp".split(
    " ",
  ),
);
/** They only group content or start a line, which the document already does. */
const PLAIN_BLOCKS = new Set(
  "address article aside body caption center details div figcaption figure footer head header hgroup html main nav search section summary tbody tfoot thead tr".split(
    " ",
  ),
);
const PLAIN_INLINES = new Set("bdi col colgroup data label picture time wbr".split(" "));
const FORMATTED_BLOCKS = new Set("blockquote dd dir dl dt fieldset form legend li menu".split(" "));

const USED_ATTRIBUTES = new Map([
  ["a", ["href"]],
  ["img", ["src", "alt", "width"]],
  ["li", ["value"]],
  ["ol", ["start", "reversed"]],
]);
const LINE_END = /\r\n|[\r\n]/;
const PIXELS = /^\d{1,4}(?:px)?$/;

const isList = (node: HtmlNode) =>
  node.type === "element" && (node.tag === "ul" || node.tag === "ol");
const isBlankText = (node: HtmlNode) => node.type === "text" && node.value.trim() === "";

/**
 * H52, #1420: rebuilds the email document from a parsed page. Only text and the attributes read
 * here by name can reach it; everything else is reported and left behind.
 */
class Converter {
  private readonly warnings = new Warnings();
  private readonly images: EmailImage[] = [];
  private listDepth = 0;

  private readonly visits = new Map<string, Visit>([
    ["a", (element, sink, context) => this.visitLink(element, sink, context)],
    ["br", (_element, sink) => sink.addBreak()],
    ["b", (element, sink, context) => this.visitStyled(element, sink, context, { bold: true })],
    [
      "strong",
      (element, sink, context) => this.visitStyled(element, sink, context, { bold: true }),
    ],
    ["i", (element, sink, context) => this.visitStyled(element, sink, context, { italic: true })],
    ["em", (element, sink, context) => this.visitStyled(element, sink, context, { italic: true })],
    ["span", (element, sink, context) => this.visitStyled(element, sink, context, {})],
    ["img", (element, sink, context) => this.visitImage(element, sink, context)],
    ["p", (element, sink, context) => this.visitBlock(element, sink, context, { paragraph: true })],
    ["pre", (element, sink, context) => this.visitPreformatted(element, sink, context)],
    ["hr", (element, sink, context) => this.visitRule(element, sink, context)],
    ["table", (element, sink, context) => this.visitTable(element, sink, context)],
    ["td", (element, sink, context) => this.visitCell(element, sink, context)],
    ["th", (element, sink, context) => this.visitCell(element, sink, context)],
    ["ul", (element, sink, context) => this.visitList(element, sink, context)],
    ["ol", (element, sink, context) => this.visitList(element, sink, context)],
    ...["h1", "h2", "h3", "h4", "h5", "h6"].map((tag): [string, Visit] => [
      tag,
      (element, sink, context) => this.visitHeading(element, sink, context),
    ]),
  ]);

  constructor(
    private readonly format: EmailContentFormat,
    private readonly imageAddress: ImageAddress,
  ) {}

  convert(page: HtmlElement) {
    const sink = new DocumentSink(this.warnings, this.format === "html");
    this.visitBlock(page, sink, {});
    return { blocks: sink.blocks, warnings: this.warnings.list() };
  }

  private visit(node: HtmlNode, sink: Sink, context: Context): void {
    if (node.type === "text") this.visitText(node.value, sink, context);
    else if (node.type === "comment") this.warnings.add(W.COMMENT_REMOVED);
    else this.visitElement(node, sink, context);
  }

  private visitAll(element: HtmlElement, sink: Sink, context: Context): void {
    for (const child of element.children) this.visit(child, sink, context);
  }

  private visitStyled(element: HtmlElement, sink: Sink, context: Context, own: TextStyle): void {
    const style = { ...own, ...writtenStyle(element.attributes.style) };
    this.visitAll(element, sink, { ...context, ...style });
  }

  private visitText(value: string, sink: Sink, context: Context): void {
    const lines = context.preformatted ? value.split(LINE_END) : [value];
    for (const [index, line] of lines.entries()) {
      if (index > 0) sink.addBreak();
      sink.addText(line, context);
    }
  }

  private visitElement(element: HtmlElement, sink: Sink, context: Context): void {
    const { tag } = element;
    if (REMOVED.has(tag)) {
      this.warnings.add(W.ELEMENT_REMOVED, tag);
      return;
    }
    this.reportAttributes(element);
    const visit = this.visits.get(tag);
    if (visit) visit(element, sink, context);
    else this.visitOther(element, sink, context);
  }

  private visitOther(element: HtmlElement, sink: Sink, context: Context): void {
    const { tag } = element;
    const isItem = tag === "li" && sink instanceof ItemSink;
    if (PLAIN_BLOCKS.has(tag) || isItem) {
      this.visitBlock(element, sink, context);
    } else if (PLAIN_INLINES.has(tag)) {
      this.visitAll(element, sink, context);
    } else {
      this.warnings.add(W.FORMATTING_REMOVED, tag);
      if (FORMATTED_BLOCKS.has(tag)) this.visitBlock(element, sink, context);
      else this.visitAll(element, sink, context);
    }
  }

  private reportAttributes(element: HtmlElement): void {
    const used = USED_ATTRIBUTES.get(element.tag);
    for (const name of Object.keys(element.attributes)) {
      if (!used?.includes(name)) this.warnings.add(W.ATTRIBUTE_REMOVED, name);
    }
  }

  private visitBlock(element: HtmlElement, sink: Sink, context: Context, own?: Context): void {
    const inner = { ...context, ...own };
    sink.endBlock(context);
    this.visitAll(element, sink, inner);
    sink.endBlock(inner);
  }

  private visitPreformatted(element: HtmlElement, sink: Sink, context: Context): void {
    this.warnings.add(W.FORMATTING_REMOVED, element.tag);
    this.visitBlock(element, sink, context, { preformatted: true });
  }

  private visitRule(element: HtmlElement, sink: Sink, context: Context): void {
    this.warnings.add(W.ELEMENT_REMOVED, element.tag);
    sink.endBlock(context);
  }

  private visitTable(element: HtmlElement, sink: Sink, context: Context): void {
    this.warnings.add(W.TABLE_FLATTENED);
    this.visitBlock(element, sink, context);
  }

  private visitCell(element: HtmlElement, sink: Sink, context: Context): void {
    sink.startCell();
    this.visitAll(element, sink, context);
  }

  private visitHeading(element: HtmlElement, sink: Sink, context: Context): void {
    const { tag } = element;
    const heading = tag === "h1" || tag === "h2" ? 2 : 3;
    if (tag !== `h${heading}`) this.warnings.add(W.HEADING_LEVEL_CHANGED, tag);
    if (sink instanceof ItemSink) this.warnings.add(W.FORMATTING_REMOVED, tag);
    this.visitBlock(element, sink, context, { heading });
  }

  private visitLink(element: HtmlElement, sink: Sink, context: Context): void {
    const href = element.attributes.href?.trim();
    const link = emailLinkUrlSchema.safeParse(href).success && href ? { href } : undefined;
    if (href !== undefined && !link) this.warnings.add(W.LINK_UNSUPPORTED, href);
    this.visitAll(element, sink, { ...context, link });
  }

  private visitImage(element: HtmlElement, sink: Sink, context: Context): void {
    const written = element.attributes.src?.trim() ?? "";
    const alt = oneLine(element.attributes.alt ?? "").trim();
    if (alt === "") {
      this.warnings.add(W.IMAGE_WITHOUT_ALT, written);
      return;
    }
    const src = this.imageAddress(written);
    if (src === null || !emailImageUrlSchema.safeParse(src).success) {
      this.warnings.add(W.IMAGE_ADDRESS_UNSUPPORTED, written);
      return;
    }
    const shortAlt = cut(alt, EMAIL_DOCUMENT_LIMITS.altLength);
    if (shortAlt !== alt) this.warnings.add(W.IMAGE_ALT_SHORTENED, alt);
    if (context.link) this.warnings.add(W.IMAGE_LINK_REMOVED, context.link.href);
    const width = this.imageWidth(element);
    sink.addImage({ type: "image", src, alt: shortAlt, ...(width && { width }) }, context);
  }

  private imageWidth(element: HtmlElement): number | undefined {
    const value = element.attributes.width?.trim();
    if (value === undefined) return undefined;
    const width = PIXELS.test(value) ? Number.parseInt(value, 10) : 0;
    if (width === 0) this.warnings.add(W.ATTRIBUTE_REMOVED, "width");
    return Math.min(width, EMAIL_COLUMN_WIDTH) || undefined;
  }

  private visitList(element: HtmlElement, sink: Sink, context: Context): void {
    const ordered = element.tag === "ol";
    this.listDepth++;
    const items = this.listItems(element, context);
    this.listDepth--;
    if (ordered && hasOwnNumbers(element)) this.warnings.add(W.LIST_NUMBERING_CHANGED);
    sink.addList({ type: "list", ordered, items }, context);
    if (this.listDepth > 0) return;
    for (const image of this.images.splice(0)) sink.addImage(image, context);
  }

  private listItems(element: HtmlElement, context: Context): EmailList["items"] {
    const items: EmailList["items"] = [];
    let item: ItemSink | undefined;
    for (const child of element.children) {
      if (isBlankText(child)) continue;
      // Old editors write a nested list beside its item instead of inside it.
      if (!item || !isList(child)) {
        items.push(...(item?.finish() ?? []));
        item = new ItemSink(this.listDepth, this.images, this.warnings);
      }
      this.visit(child, item, context);
    }
    items.push(...(item?.finish() ?? []));
    return items;
  }
}

function hasOwnNumbers(list: HtmlElement): boolean {
  if (Number(list.attributes.start ?? 1) !== 1) return true;
  if (list.attributes.reversed !== undefined) return true;
  return list.children.some(
    (node) => node.type === "element" && node.tag === "li" && node.attributes.value !== undefined,
  );
}

export const convertHtml = (
  page: HtmlElement,
  format: EmailContentFormat,
  imageAddress: ImageAddress,
) => new Converter(format, imageAddress).convert(page);
