import { Parser } from "htmlparser2";
import { contentTooComplex } from "./errors.js";

export interface HtmlElement {
  type: "element";
  tag: string;
  attributes: Record<string, string>;
  children: HtmlNode[];
}

export type HtmlNode = HtmlElement | { type: "text"; value: string } | { type: "comment" };

const MAX_DEPTH = 100;
const MAX_ELEMENTS = 5000;

/** Stops as soon as the page is too deep or too large, so what follows can walk it safely. */
export function parseHtml(source: string): HtmlElement {
  const root: HtmlElement = { type: "element", tag: "body", attributes: {}, children: [] };
  const open = [root];
  let elements = 0;
  const siblings = () => (open.at(-1) as HtmlElement).children;
  const parser = new Parser({
    onopentag(tag, attributes) {
      if (++elements > MAX_ELEMENTS || open.length > MAX_DEPTH) throw contentTooComplex();
      const element: HtmlElement = { type: "element", tag, attributes, children: [] };
      siblings().push(element);
      open.push(element);
    },
    onclosetag() {
      open.pop();
    },
    ontext(value) {
      const last = siblings().at(-1);
      if (last?.type === "text") last.value += value;
      else siblings().push({ type: "text", value });
    },
    oncomment() {
      siblings().push({ type: "comment" });
    },
  });
  parser.end(source);
  return root;
}
