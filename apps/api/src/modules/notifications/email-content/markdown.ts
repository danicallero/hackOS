import MarkdownIt from "markdown-it";
import { contentTooComplex } from "./errors.js";

const MAX_NESTING = 40;

const parser = new MarkdownIt({
  html: true,
  linkify: true,
  // Line breaks stay as typed, like everywhere else hackOS shows Markdown.
  breaks: true,
  maxNesting: MAX_NESTING,
});
// Without this the parser would leave an unsafe link as typed, and nothing would report it.
parser.validateLink = () => true;
// Only addresses with their scheme: a file name such as "rules.md" is also a domain.
parser.linkify.set({ fuzzyLink: false });

/** The HTML is not safe and is never sent: it is only read again as pasted HTML would be. */
export function markdownToHtml(source: string): string {
  const tokens = parser.parse(source, {});
  // The parser skips what is nested deeper, without a sign.
  if (tokens.some((token) => token.level >= MAX_NESTING - 1)) throw contentTooComplex();
  return parser.renderer.render(tokens, parser.options, {});
}
