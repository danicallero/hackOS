import "./env.js";
import type { EmailBlock, EmailInline, EmailText } from "@hackos/shared/email-document";
import { describe, expect, it } from "vitest";
import { type RichEmail, renderRichEmail } from "../../src/modules/notifications/rich-email.js";
import { renderEmailTemplate } from "../../src/modules/notifications/templates.js";

/** H52, #1420 */

const text = (value: string): EmailText => ({ type: "text", text: value });
const paragraph = (...content: EmailInline[]): EmailBlock => ({ type: "paragraph", content });
const render = (blocks: EmailBlock[], fields: Partial<RichEmail> = {}) =>
  renderRichEmail({ subject: "News", body: { blocks }, ...fields }, "en");

/** Everything the wrapper puts around the body, so that only what the document adds is compared. */
function bodyHtml(html: string): string {
  const start = html.indexOf("</h1>") + "</h1>".length;
  return html.slice(start, html.indexOf("</td>\n            </tr>", start)).trim();
}

describe("rich email body", () => {
  it("renders each block with inline styles only", () => {
    const { html } = render([
      { type: "heading", level: 2, content: [text("When")] },
      { type: "heading", level: 3, content: [text("Where")] },
      paragraph(
        { type: "text", text: "Bold", bold: true },
        text(" and "),
        { type: "text", text: "both", bold: true, italic: true },
        { type: "break" },
        {
          type: "link",
          href: "https://example.com/?a=1&b=2",
          content: [text("the "), { type: "text", text: "plan", italic: true }],
        },
      ),
      { type: "image", src: "https://media.example.com/a.png", alt: "The venue", width: 300 },
    ]);
    const body = bodyHtml(html);
    expect(body).toMatch(/<h2 style="[^"]+">When<\/h2>\n<h3 style="[^"]+">Where<\/h3>/);
    expect(body).toContain("<strong>Bold</strong> and <strong><em>both</em></strong><br/>");
    expect(body).toMatch(
      /<a href="https:\/\/example\.com\/\?a=1&amp;b=2" target="_blank" rel="noopener" style="[^"]+">the <em>plan<\/em><\/a>/,
    );
    expect(body).toMatch(
      /<img src="https:\/\/media\.example\.com\/a\.png" alt="The venue" width="300" style="[^"]*width:100%;max-width:300px;/,
    );
  });

  it("nests lists inside their item, in HTML and in text", () => {
    const { html, text: plain } = render([
      {
        type: "list",
        ordered: true,
        items: [
          {
            content: [text("Bring"), { type: "break" }, text("these")],
            lists: [
              {
                type: "list",
                ordered: false,
                items: [
                  {
                    content: [text("Laptop")],
                    lists: [
                      { type: "list", ordered: true, items: [{ content: [text("Charger")] }] },
                    ],
                  },
                ],
              },
            ],
          },
          { content: [text("Arrive")] },
        ],
      },
    ]);
    expect(bodyHtml(html).replaceAll(/ style="[^"]*"/g, "")).toBe(
      "<ol><li>Bring<br/>these<ul><li>Laptop<ol><li>Charger</li></ol></li></ul></li><li>Arrive</li></ol>",
    );
    expect(plain).toBe("1. Bring\n   these\n   - Laptop\n     1. Charger\n2. Arrive");
  });

  it("writes the plain-text alternative with every address and image description", () => {
    const { text: plain } = render([
      { type: "heading", level: 2, content: [text("Hello <all>")] },
      paragraph(
        text("Read "),
        { type: "link", href: "https://example.com/plan", content: [text("the plan")] },
        text(" or write to "),
        { type: "link", href: "mailto:help@example.com", content: [text("help@example.com")] },
      ),
      { type: "image", src: "https://media.example.com/a.png", alt: "The venue" },
      { type: "button", label: "Apply", href: "https://example.com/apply" },
    ]);
    expect(plain).toBe(
      "Hello <all>\n\nRead the plan (https://example.com/plan) or write to help@example.com\n\n[The venue]\n\nApply: https://example.com/apply",
    );
  });

  it("escapes markup in every field that takes text", () => {
    const attack = `"><script>alert(1)</script><img src=x onerror="alert(1)">{{name}}`;
    const { html } = render(
      [
        { type: "heading", level: 2, content: [text(attack)] },
        paragraph(text(attack), {
          type: "link",
          href: `https://example.com/"><script>alert(1)</script>`,
          content: [text(attack)],
        }),
        { type: "list", ordered: false, items: [{ content: [text(attack)] }] },
        { type: "image", src: `https://example.com/"onerror="alert(1)`, alt: attack },
        { type: "button", label: attack, href: `https://example.com/"onclick="alert(1)` },
      ],
      { subject: attack, preheader: attack },
    );
    expect(html).not.toContain("<script");
    expect(html).not.toContain("<img src=x");
    expect(html).not.toMatch(/"\s*on(?:error|click)=/);
    // Text, link text, list, alternative text, label and heading, plus title, preheader and h1.
    expect(html.split("&lt;script&gt;alert(1)&lt;/script&gt;&lt;img src=x")).toHaveLength(10);
  });

  it.each([
    { type: "button", label: "Go", href: "javascript:alert(1)" },
    { type: "image", src: "data:image/svg+xml,<svg/>", alt: "x" },
    { type: "html", html: "<script>alert(1)</script>" },
  ])("throws instead of rendering a stored body that is not valid: %j", (block) => {
    expect(() => render([block as EmailBlock])).toThrow();
  });

  it("uses the button of transactional mail and nothing the dark theme does not cover", () => {
    const url = "https://example.com/apply";
    const { html } = render([
      paragraph({ type: "link", href: url, content: [text("Plan")] }),
      { type: "button", label: "Apply", href: url },
    ]);
    const notice = renderEmailTemplate(
      { template: "generic", subject: "News", body: `[Apply](${url})` },
      "en",
    );
    expect(bodyHtml(html)).toContain(bodyHtml(notice.html));
    // The dark rules reach the text and links of `.email-body`; any other inline color would stay.
    const withoutButton = bodyHtml(html).replace(bodyHtml(notice.html), "");
    expect(withoutButton.match(/(?:color|background)[^;]*;/g)).toEqual(["color:#030846;"]);
    expect(html).toMatch(/<td class="email-body email-text"/);
    expect(html).toMatch(/\.email-text, \.email-title, \.email-body a \{ color:#FAFAFA !important/);
  });

  it("keeps the wrapper of transactional mail, in the language of the message", () => {
    const body = { blocks: [paragraph(text("Same text"))] };
    for (const language of ["es", "gl", "en"] as const) {
      const rich = renderRichEmail({ subject: "News", body }, language);
      const notice = renderEmailTemplate(
        { template: "generic", subject: "News", body: "Same text" },
        language,
      );
      expect(rich).toEqual(notice);
    }
  });

  it("shows the given preheader, or the start of the text", () => {
    const blocks = [paragraph(text("The text starts here"))];
    expect(render(blocks, { preheader: "Doors & food" }).html).toContain(">Doors &amp; food</div>");
    expect(render(blocks).html).toContain(">The text starts here</div>");
  });
});
