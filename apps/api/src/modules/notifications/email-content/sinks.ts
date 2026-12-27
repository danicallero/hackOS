import { EMAIL_CONTENT_WARNINGS as W } from "@hackos/shared/email-content";
import {
  EMAIL_DOCUMENT_LIMITS,
  type EmailBlock,
  type EmailInline,
  type EmailList,
} from "@hackos/shared/email-document";
import { InlineContent, type TextStyle } from "./inline.js";
import type { Warnings } from "./warnings.js";

export interface Context extends TextStyle {
  heading?: 2 | 3;
  /** Directly in a paragraph of the source, where a link on its own is a button. */
  paragraph?: true;
  preformatted?: true;
}

export type EmailImage = Extract<EmailBlock, { type: "image" }>;
type EmailListItem = EmailList["items"][number];

const ADDRESS_LABEL = /^(?:https?:\/\/|www\.)/i;

/** Where the content being read goes: the document itself or one item of a list. */
export abstract class Sink {
  protected readonly content = new InlineContent();
  /** What separates the next visible text from the text before it. */
  protected pending?: "cell" | "line";

  abstract endBlock(context: Context): void;
  abstract addImage(image: EmailImage, context: Context): void;
  abstract addList(list: EmailList, context: Context): void;

  addText(source: string, style: TextStyle): void {
    if (this.pending) {
      if (source.trim() === "") return;
      if (this.pending === "cell") this.content.addText(" | ", {});
      else this.content.addBreak();
      this.pending = undefined;
    }
    this.content.addText(source, style);
  }

  addBreak(): void {
    if (!this.pending) this.content.addBreak();
  }

  startCell(): void {
    if (!this.content.isEmpty) this.pending ??= "cell";
  }
}

export class DocumentSink extends Sink {
  readonly blocks: EmailBlock[] = [];

  constructor(
    private readonly warnings: Warnings,
    private readonly reportsButtons: boolean,
  ) {
    super();
  }

  endBlock({ heading, paragraph }: Context): void {
    const content = this.content.take();
    this.pending = undefined;
    if (!content) return;
    if (heading) {
      this.blocks.push({ type: "heading", level: heading, content });
      return;
    }
    const button = paragraph && buttonFrom(content);
    this.blocks.push(button || { type: "paragraph", content });
    if (button && this.reportsButtons) this.warnings.add(W.LINK_AS_BUTTON, button.label);
  }

  addImage(image: EmailImage, context: Context): void {
    this.endBlock(context);
    this.blocks.push(image);
  }

  addList(list: EmailList, context: Context): void {
    this.endBlock(context);
    if (list.items.length > 0) this.blocks.push(list as EmailBlock);
  }
}

/** The same rule as the text templates: a labeled link alone on its line is a button. */
function buttonFrom(content: EmailInline[]): Extract<EmailBlock, { type: "button" }> | undefined {
  const [link] = content;
  if (content.length !== 1 || link?.type !== "link") return undefined;
  const label = link.content.map((run) => run.text).join("");
  const isAddress = ADDRESS_LABEL.test(label) || link.href === `mailto:${label}`;
  if (isAddress || label.length > EMAIL_DOCUMENT_LIMITS.buttonLabelLength) return undefined;
  return { type: "button", label, href: link.href };
}

export class ItemSink extends Sink {
  private readonly lists: EmailList[] = [];
  private readonly following: EmailListItem[] = [];

  constructor(
    private readonly depth: number,
    private readonly images: EmailImage[],
    private readonly warnings: Warnings,
  ) {
    super();
  }

  override addText(source: string, style: TextStyle): void {
    const afterList = this.lists.length + this.following.length > 0;
    if (afterList && source.trim() !== "") this.warnings.add(W.LIST_TEXT_MOVED);
    super.addText(source, style);
  }

  endBlock(): void {
    if (!this.content.isEmpty) this.pending = "line";
  }

  addImage(image: EmailImage): void {
    this.warnings.add(W.IMAGE_MOVED, image.src);
    this.images.push(image);
  }

  addList(list: EmailList): void {
    this.endBlock();
    if (list.items.length === 0) return;
    if (this.depth < EMAIL_DOCUMENT_LIMITS.listDepth) {
      this.lists.push(list);
      return;
    }
    this.warnings.add(W.LIST_FLATTENED);
    this.following.push(...list.items);
  }

  /** An item needs text of its own, so without it the items inside take its place. */
  finish(): EmailListItem[] {
    const content = this.content.take();
    if (content) {
      return [{ content, ...(this.lists.length > 0 && { lists: this.lists }) }, ...this.following];
    }
    if (this.lists.length > 0) this.warnings.add(W.LIST_FLATTENED);
    return [...this.lists.flatMap((list) => list.items), ...this.following];
  }
}
