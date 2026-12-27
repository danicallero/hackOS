import {
  EMAIL_DOCUMENT_LIMITS,
  type EmailInline,
  type EmailText,
} from "@hackos/shared/email-document";
import { oneLine } from "./warnings.js";

/** Shared by every run inside one link of the source; its identity keeps neighbors apart. */
export interface LinkTarget {
  href: string;
}

export interface TextStyle {
  bold?: true;
  italic?: true;
  link?: LinkTarget;
}

interface Run {
  text: string;
  style: TextStyle;
}

const sameStyle = (a: TextStyle, b: TextStyle) =>
  a.bold === b.bold && a.italic === b.italic && a.link === b.link;

const isVisible = (text: string) => text.trim() !== "";

/** The text of one block while it is read, with white space collapsed as a browser would. */
export class InlineContent {
  private pieces: (Run | "break")[] = [];
  private visible = false;

  get isEmpty(): boolean {
    return !this.visible;
  }

  addText(source: string, style: TextStyle): void {
    const last = this.lastRun();
    const collapsed = oneLine(source);
    const afterSpace = !last || last.text.endsWith(" ");
    const text = afterSpace && collapsed.startsWith(" ") ? collapsed.slice(1) : collapsed;
    if (text === "") return;
    this.visible ||= isVisible(text);
    if (last && sameStyle(last.style, style)) last.text += text;
    else this.pieces.push({ text, style });
  }

  addBreak(): void {
    if (this.visible) this.pieces.push("break");
  }

  /** Empties the block. Undefined when a reader would see nothing. */
  take(): EmailInline[] | undefined {
    const inlines = this.visible ? this.toInlines() : undefined;
    this.pieces = [];
    this.visible = false;
    return inlines;
  }

  private lastRun(): Run | undefined {
    const last = this.pieces.at(-1);
    return last === "break" ? undefined : last;
  }

  private trimEnd(): void {
    while (this.pieces.length > 0) {
      const last = this.lastRun();
      if (last) last.text = last.text.trimEnd();
      if (last?.text) return;
      this.pieces.pop();
    }
  }

  private toInlines(): EmailInline[] {
    this.trimEnd();
    const inlines: EmailInline[] = [];
    let open: { target: LinkTarget; content: EmailText[] } | undefined;
    for (const piece of this.pieces) {
      const target = piece === "break" ? undefined : piece.style.link;
      if (open && open.target !== target) {
        inlines.push(...closeLink(open.target, open.content));
        open = undefined;
      }
      if (piece === "break") inlines.push({ type: "break" });
      else if (!target) inlines.push(...textRuns(piece));
      else if (open) open.content.push(...textRuns(piece));
      else open = { target, content: textRuns(piece) };
    }
    if (open) inlines.push(...closeLink(open.target, open.content));
    return inlines;
  }
}

function closeLink({ href }: LinkTarget, content: EmailText[]): EmailInline[] {
  return content.some((run) => isVisible(run.text)) ? [{ type: "link", href, content }] : content;
}

function textRuns({ text, style: { bold, italic } }: Run): EmailText[] {
  const runs: EmailText[] = [];
  for (let start = 0; start < text.length; ) {
    const part = cut(text, EMAIL_DOCUMENT_LIMITS.textLength, start);
    runs.push({ type: "text", text: part, ...(bold && { bold }), ...(italic && { italic }) });
    start += part.length;
  }
  return runs;
}

/** At most `size` characters, never ending in half of a surrogate pair. */
export function cut(text: string, size: number, start = 0): string {
  const end = start + size;
  const splitsPair = end < text.length && (text.codePointAt(end - 1) as number) > 0xffff;
  return text.slice(start, splitsPair ? end - 1 : end);
}
