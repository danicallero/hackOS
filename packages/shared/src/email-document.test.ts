import { describe, expect, it } from "vitest";
import {
  EMAIL_COLUMN_WIDTH,
  emailDocumentSchema,
  EMAIL_DOCUMENT_LIMITS as LIMITS,
} from "./email-document.js";

/** H52, #1420 */

const text = (value: string) => ({ type: "text", text: value });
const paragraph = (...content: unknown[]) => ({ type: "paragraph", content });
const anchor = { type: "link", href: "https://example.com", content: [text("here")] };
const link = (href: string) => paragraph({ ...anchor, href });
const image = (fields: object) => ({
  type: "image",
  src: "https://media.example.com/a.png",
  alt: "The venue",
  ...fields,
});
const button = (fields: object) => ({
  type: "button",
  label: "Apply",
  href: "https://hackos.example.com",
  ...fields,
});
const accepts = (...blocks: unknown[]) => emailDocumentSchema.safeParse({ blocks }).success;

function nestedList(depth: number): object {
  const item = { content: [text("item")] };
  return {
    type: "list",
    ordered: false,
    items: [depth > 1 ? { ...item, lists: [nestedList(depth - 1)] } : item],
  };
}

describe("email document", () => {
  it("accepts every block and keeps it unchanged", () => {
    const document = {
      blocks: [
        { type: "heading", level: 2, content: [text("Title")] },
        paragraph({ ...text("Bold"), bold: true, italic: true }, { type: "break" }, text(" ")),
        nestedList(LIMITS.listDepth),
        image({ width: EMAIL_COLUMN_WIDTH }),
        button({}),
      ],
    };
    expect(emailDocumentSchema.parse(document)).toEqual(document);
  });

  it.each([
    "https://example.com/a?b=1&c=2#d",
    "HTTP://example.com",
    "https://example.com/it's-(here)",
    "mailto:help@example.com",
    "mailto:help@example.com?subject=Hello%20there",
  ])("accepts the link %s", (href) => {
    expect(accepts(link(href), button({ href }))).toBe(true);
  });

  it.each([
    "javascript:alert(1)",
    "JaVaScRiPt:alert(1)",
    "java\nscript:alert(1)",
    " https://example.com",
    "https://exam\tple.com",
    "https://example.com/\u202Egnp.exe",
    "https:\\\\example.com",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:x",
    "file:///etc/passwd",
    "blob:https://example.com/1",
    "cid:event-ticket@hackos",
    "//example.com",
    "/apply",
    "https:example.com",
    "https://",
    "https:///example.com",
    "https://hackos.example.com@evil.example.com",
    "https://user:pass@example.com",
    "mailto:",
    "mailto:a@example.com,b@example.com",
    "",
    `https://example.com/${"a".repeat(LIMITS.urlLength)}`,
  ])("refuses the address %j in links, images and buttons", (url) => {
    expect(accepts(link(url))).toBe(false);
    expect(accepts(button({ href: url }))).toBe(false);
    expect(accepts(image({ src: url }))).toBe(false);
  });

  it("refuses an image from a mailto address", () => {
    expect(accepts(image({ src: "mailto:help@example.com" }))).toBe(false);
  });

  it.each([
    ["raw HTML block", { type: "html", html: "<b>x</b>" }],
    ["style on a block", { ...paragraph(text("x")), style: "color:red" }],
    ["class on a run", paragraph({ ...text("x"), class: "email-btn" })],
    ["handler on an image", image({ onerror: "alert(1)" })],
    ["first-level heading", { type: "heading", level: 1, content: [text("x")] }],
    ["link inside a link", paragraph({ ...anchor, content: [anchor] })],
    ["image without alternative text", image({ alt: undefined })],
    ["image with blank alternative text", image({ alt: "  " })],
    ["image wider than the column", image({ width: EMAIL_COLUMN_WIDTH + 1 })],
    ["image without width", image({ width: 0 })],
    ["blank button", button({ label: " " })],
    ["blank paragraph", paragraph(text(" "), { type: "break" })],
    ["empty paragraph", paragraph()],
    ["empty list", { type: "list", ordered: true, items: [] }],
    ["link without visible text", paragraph({ ...anchor, content: [text(" ")] })],
  ])("refuses: %s", (_name, block) => {
    expect(accepts(paragraph(text("fine")), block)).toBe(false);
  });

  it.each([
    "a\nb",
    "a\rb",
    "a\tb",
    "a\u0000b",
    "a\u0085b",
    "a\ud800b",
  ])("refuses the control character in %j in every text field", (value) => {
    expect(accepts(paragraph(text(value)))).toBe(false);
    expect(accepts(image({ alt: value }))).toBe(false);
    expect(accepts(button({ label: value }))).toBe(false);
  });

  it("limits nesting, also when it is deep enough to end the stack", () => {
    expect(accepts(nestedList(LIMITS.listDepth))).toBe(true);
    expect(accepts(nestedList(LIMITS.listDepth + 1))).toBe(false);
    expect(accepts(nestedList(3000))).toBe(false);
  });

  it("limits each field and collection at its exact size", () => {
    const item = { content: [text("a")] };
    const list = (items: number) => ({
      type: "list",
      ordered: true,
      items: Array.from({ length: items }, () => item),
    });
    const sizes: [number, (size: number) => unknown[]][] = [
      [LIMITS.blocks, (size) => Array.from({ length: size }, () => paragraph(text("a")))],
      [LIMITS.inlinesPerBlock, (size) => [paragraph(...Array(size).fill(text("a")))]],
      [LIMITS.itemsPerList, (size) => [list(size)]],
      [LIMITS.textLength, (size) => [paragraph(text("a".repeat(size)))]],
      [LIMITS.altLength, (size) => [image({ alt: "a".repeat(size) })]],
      [LIMITS.buttonLabelLength, (size) => [button({ label: "a".repeat(size) })]],
      [
        LIMITS.listsPerItem,
        (size) => [
          { type: "list", ordered: false, items: [{ ...item, lists: Array(size).fill(list(1)) }] },
        ],
      ],
    ];
    for (const [limit, blocks] of sizes) {
      expect(accepts(...blocks(limit))).toBe(true);
      expect(accepts(...blocks(limit + 1))).toBe(false);
    }
  });

  it("limits the whole document even when each block is within its own limit", () => {
    const long = paragraph(text("a".repeat(LIMITS.textLength)));
    expect(accepts(...Array(7).fill(long))).toBe(true);
    expect(accepts(...Array(8).fill(long))).toBe(false);
  });

  it("needs at least one block", () => {
    expect(accepts()).toBe(false);
  });
});
