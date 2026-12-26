import "./env.js";
import {
  EMAIL_CONTENT_LENGTH,
  EMAIL_CONTENT_WARNINGS,
  type EmailContentFormat,
} from "@hackos/shared/email-content";
import {
  EMAIL_DOCUMENT_LIMITS,
  type EmailBlock,
  type EmailInline,
  type EmailText,
} from "@hackos/shared/email-document";
import commonEn from "@hackos/shared/locales/en/common.json" with { type: "json" };
import commonEs from "@hackos/shared/locales/es/common.json" with { type: "json" };
import commonGl from "@hackos/shared/locales/gl/common.json" with { type: "json" };
import { describe, expect, it } from "vitest";
import { parseEmailContent } from "../../src/modules/notifications/email-content/index.js";
import { renderRichEmail } from "../../src/modules/notifications/rich-email.js";

/** H52, #1420 */

const text = (value: string, style: Omit<EmailText, "type" | "text"> = {}): EmailText => ({
  type: "text",
  text: value,
  ...style,
});
const link = (href: string, ...content: EmailText[]): EmailInline => ({
  type: "link",
  href,
  content,
});
const paragraph = (...content: EmailInline[]): EmailBlock => ({ type: "paragraph", content });
const blocksOf = (source: string, format: EmailContentFormat = "html") =>
  parseEmailContent(source, format).document.blocks;
/** Compact form: code, detail and count of each warning. */
const warningsOf = (source: string, format: EmailContentFormat = "html") =>
  parseEmailContent(source, format).warnings.map(({ code, detail, count }) =>
    [code, detail, count > 1 ? `x${count}` : undefined].filter(Boolean).join(" "),
  );

function failure(source: string, format: EmailContentFormat): unknown {
  try {
    parseEmailContent(source, format);
  } catch (error) {
    return (error as { details?: { code?: string } }).details?.code ?? error;
  }
  return "no error";
}

const SRC = "https://media.example.com/a.png";
const URL = "https://example.com/apply";

/** Every block, written both ways. */
const EQUIVALENTS: [string, string, string, EmailBlock[]][] = [
  [
    "headings",
    "## When\n\n### Where",
    "<h2>When</h2><h3>Where</h3>",
    [
      { type: "heading", level: 2, content: [text("When")] },
      { type: "heading", level: 3, content: [text("Where")] },
    ],
  ],
  [
    "bold, italic and both",
    "a **b** *c* ***d***",
    "<p>a <strong>b</strong> <em>c</em> <em><strong>d</strong></em></p>",
    [
      paragraph(
        text("a "),
        text("b", { bold: true }),
        text(" "),
        text("c", { italic: true }),
        text(" "),
        text("d", { bold: true, italic: true }),
      ),
    ],
  ],
  [
    "line breaks",
    "one\ntwo",
    "<p>one<br>two</p>",
    [paragraph(text("one"), { type: "break" }, text("two"))],
  ],
  [
    "links inside text",
    `See [the *plan*](${URL}) or [write](mailto:help@example.com)`,
    `<p>See <a href="${URL}">the <i>plan</i></a> or <a href="mailto:help@example.com">write</a></p>`,
    [
      paragraph(
        text("See "),
        link(URL, text("the "), text("plan", { italic: true })),
        text(" or "),
        link("mailto:help@example.com", text("write")),
      ),
    ],
  ],
  [
    "a link alone in its paragraph as a button",
    `[Apply **now**](${URL})`,
    `<p> <a href="${URL}">Apply <b>now</b></a> </p>`,
    [{ type: "button", label: "Apply now", href: URL }],
  ],
  [
    "an image between two paragraphs",
    `before ![The  venue](${SRC}) after`,
    `<p>before <img src="${SRC}" alt="The  venue"> after</p>`,
    [
      paragraph(text("before")),
      { type: "image", src: SRC, alt: "The venue" },
      paragraph(text("after")),
    ],
  ],
  [
    "lists of three levels",
    "1. one\n2. two\n   - two a\n     1. two a one\n   - two b",
    "<ol><li>one</li><li>two<ul><li>two a<ol><li>two a one</li></ol></li><li>two b</li></ul></li></ol>",
    [
      {
        type: "list",
        ordered: true,
        items: [
          { content: [text("one")] },
          {
            content: [text("two")],
            lists: [
              {
                type: "list",
                ordered: false,
                items: [
                  {
                    content: [text("two a")],
                    lists: [
                      { type: "list", ordered: true, items: [{ content: [text("two a one")] }] },
                    ],
                  },
                  { content: [text("two b")] },
                ],
              },
            ],
          },
        ],
      },
    ],
  ],
  [
    "a list item with two paragraphs",
    "- one\n\n  more\n\n- two",
    "<ul><li><p>one</p><p>more</p></li><li><p>two</p></li></ul>",
    [
      {
        type: "list",
        ordered: false,
        items: [
          { content: [text("one"), { type: "break" }, text("more")] },
          { content: [text("two")] },
        ],
      },
    ],
  ],
  [
    "characters with a meaning in HTML",
    "Q&A: 1 < 2 &amp; \\*not bold\\*",
    "<p>Q&amp;A: 1 &lt; 2 &amp; *not bold*</p>",
    [paragraph(text("Q&A: 1 < 2 & *not bold*"))],
  ],
];

describe("campaign email content", () => {
  it.each(
    EQUIVALENTS,
  )("reads %s the same from Markdown and HTML", (_name, markdown, html, blocks) => {
    const fromMarkdown = parseEmailContent(markdown, "markdown");
    expect(fromMarkdown).toEqual({ document: { blocks }, warnings: [] });
    expect(blocksOf(html)).toEqual(blocks);
    expect(warningsOf(html)).toEqual(
      blocks[0]?.type === "button" ? [`link_as_button ${blocks[0].label}`] : [],
    );
  });

  it("goes through the renderer as HTML and as plain text", () => {
    const { document } = parseEmailContent(
      `## Doors\n\nCome **early**, see [the plan](${URL}).\n\n1. Badge\n   - Photo ID\n\n![The venue](${SRC})\n\n[Apply](${URL})`,
      "markdown",
    );
    const email = renderRichEmail({ subject: "News", body: document }, "en");
    expect(email.text).toBe(
      `Doors\n\nCome early, see the plan (${URL}).\n\n1. Badge\n   - Photo ID\n\n[The venue]\n\nApply: ${URL}`,
    );
    expect(email.html).toMatch(/<h2 [^>]+>Doors<\/h2>/);
    expect(email.html).toContain("Come <strong>early</strong>, see <a href=");
    expect(email.html).toMatch(/<li [^>]+>Badge<ul [^>]+><li [^>]+>Photo ID<\/li><\/ul><\/li>/);
    expect(email.html).toContain(`<img src="${SRC}" alt="The venue"`);
    expect(email.html).toContain('class="email-btn"');
  });

  describe("text", () => {
    it("collapses white space like a browser, across tags, and keeps no-break spaces", () => {
      expect(blocksOf("<p>\n a\t <b> b </b>\r\n c&nbsp;d \u0001</p>")).toEqual([
        paragraph(text("a "), text("b ", { bold: true }), text("c\u00a0d")),
      ]);
    });

    it("drops blocks that show nothing", () => {
      expect(
        blocksOf("<p>&nbsp;</p><p><br></p><h2> </h2><ul><li> </li></ul><p>a<br><br></p>"),
      ).toEqual([paragraph(text("a"))]);
    });

    it("keeps text outside any block, and starts a line where the page did", () => {
      expect(blocksOf("a<div>b<section>c</section>d</div><span>e</span>")).toEqual(
        ["a", "b", "c", "d", "e"].map((value) => paragraph(text(value))),
      );
    });

    it("splits a long run without breaking a character in two", () => {
      const long = `a${"😀".repeat(EMAIL_DOCUMENT_LIMITS.textLength / 2)}`;
      const [block] = blocksOf(long);
      const content = block?.type === "paragraph" ? (block.content as EmailText[]) : [];
      expect(content.map((run) => run.text.length)).toEqual([4999, 2]);
      expect(content.map((run) => run.text).join("")).toBe(long);
    });

    it("replaces half of a surrogate pair", () => {
      expect(blocksOf("<p>a\ud800b</p>")).toEqual([paragraph(text("a\ufffdb"))]);
    });

    it("keeps a link around several blocks on each of them", () => {
      expect(blocksOf(`<a href="${URL}"><div>a</div><div>b</div></a>`)).toEqual([
        paragraph(link(URL, text("a"))),
        paragraph(link(URL, text("b"))),
      ]);
    });

    it.each([
      [`<p><a href="${URL}">${URL}</a></p>`, "html"],
      [URL, "markdown"],
      ["help@example.com", "markdown"],
      [`<p><a href="${URL}">${"a".repeat(81)}</a></p>`, "html"],
      [`<div><a href="${URL}">Privacy</a></div>`, "html"],
    ] as const)("leaves %s as a link instead of a button", (source, format) => {
      expect(blocksOf(source, format)).toMatchObject([
        { type: "paragraph", content: [{ type: "link" }] },
      ]);
    });
  });

  describe("styles", () => {
    it("reads a paste from Google Docs, which is bold only where its style says so", () => {
      const source = `<b style="font-weight:normal;" id="docs-internal-guid-1"><p dir="ltr"><span
        style="font-size:11pt;font-weight:400;font-style:normal">Closes on </span><span
        style="font-size:11pt;font-weight:700;font-style:normal">Sunday</span><span
        style="font-weight:400;font-style:italic"> at noon</span></p></b>`;
      expect(blocksOf(source)).toEqual([
        paragraph(
          text("Closes on "),
          text("Sunday", { bold: true }),
          text(" at noon", { italic: true }),
        ),
      ]);
      expect(warningsOf(source)).toContain("attribute_removed style x4");
    });

    it.each([
      ['<span style="FONT-WEIGHT: Bold">a</span>', { bold: true }],
      ['<span style="font-weight:600">a</span>', { bold: true }],
      ['<span style="font-weight:500">a</span>', {}],
      ['<b style="font-weight:inherit">a</b>', { bold: true }],
      ['<b style="font-weight:">a</b>', { bold: true }],
      ['<i style="font-style:normal">a</i>', {}],
      ['<b><span style="color:red;font-style:italic">a</span></b>', { bold: true, italic: true }],
    ])("%s", (source, style) => {
      expect(blocksOf(source)).toEqual([paragraph(text("a", style))]);
    });
  });

  describe("warnings", () => {
    const list = (...items: string[]) => ({
      type: "list",
      ordered: false,
      items: items.map((item) => ({ content: [text(item)] })),
    });

    it.each<[string, string, string[], unknown[]]>([
      [
        "a table",
        "<table><tr><th>Day</th><th>Hour</th></tr><tr><td><p>Fri</p></td><td></td><td>9</td></tr></table>",
        ["table_flattened"],
        [paragraph(text("Day | Hour")), paragraph(text("Fri")), paragraph(text("9"))],
      ],
      [
        "an image without alternative text",
        `<p>a<img src="${SRC}"><img src="${SRC}" alt=" "></p>`,
        [`image_without_alt ${SRC} x2`],
        [paragraph(text("a"))],
      ],
      [
        "an image that is not on the web",
        '<p>a<img src="cid:logo" alt="Logo"><img alt="None"></p>',
        ["image_address_unsupported cid:logo", "image_address_unsupported"],
        [paragraph(text("a"))],
      ],
      [
        "a linked image",
        `<a href="${URL}"><img src="${SRC}" alt="Venue"></a>`,
        [`image_link_removed ${URL}`],
        [{ type: "image", src: SRC, alt: "Venue" }],
      ],
      [
        "an image in a list",
        `<ul><li>a<img src="${SRC}" alt="Venue"></li><li>b</li></ul><p>c</p>`,
        [`image_moved ${SRC}`],
        [list("a", "b"), { type: "image", src: SRC, alt: "Venue" }, paragraph(text("c"))],
      ],
      [
        "links the email cannot open",
        '<p><a href="/apply">a</a> <a href="tel:123">b</a> <a href="">c</a> <a name="x">d</a></p>',
        [
          "link_unsupported /apply",
          "link_unsupported tel:123",
          "link_unsupported",
          "attribute_removed name",
        ],
        [paragraph(text("a b c d"))],
      ],
      [
        "other heading levels",
        "<h1>a</h1><h4>b</h4><h6>c</h6>",
        ["heading_level_changed h1", "heading_level_changed h4", "heading_level_changed h6"],
        [
          { type: "heading", level: 2, content: [text("a")] },
          { type: "heading", level: 3, content: [text("b")] },
          { type: "heading", level: 3, content: [text("c")] },
        ],
      ],
      [
        "lost formatting",
        "<blockquote>a</blockquote><p>b <u>c</u> <code>d</code></p><pre>e\n  f</pre><hr>",
        [
          "formatting_removed blockquote",
          "formatting_removed u",
          "formatting_removed code",
          "formatting_removed pre",
          "element_removed hr",
        ],
        [
          paragraph(text("a")),
          paragraph(text("b c d")),
          paragraph(text("e"), { type: "break" }, text("f")),
        ],
      ],
      [
        "text after a nested list",
        "<ul><li>a<ul><li>b</li></ul>c</li></ul>",
        ["list_text_moved"],
        [
          {
            type: "list",
            ordered: false,
            items: [{ content: [text("a"), { type: "break" }, text("c")], lists: [list("b")] }],
          },
        ],
      ],
      [
        "a nested list without a parent item",
        "<ul><li><ul><li>a</li></ul></li><li>b</li></ul>",
        ["list_flattened"],
        [list("a", "b")],
      ],
      [
        "a heading in a list and an item without one",
        "<ul><li><h2>a</h2></li></ul><li>b</li>",
        ["formatting_removed h2", "formatting_removed li"],
        [list("a"), paragraph(text("b"))],
      ],
      [
        "comments, styles and unknown elements",
        '<!-- x --><p style="color:red" class="big" onclick="alert(1)">a <my-tag>b</my-tag></p>',
        [
          "comment_removed",
          "attribute_removed style",
          "attribute_removed class",
          "attribute_removed onclick",
          "formatting_removed my-tag",
        ],
        [paragraph(text("a b"))],
      ],
    ])("reports %s and keeps the rest", (_name, html, warnings, blocks) => {
      expect(warningsOf(html)).toEqual(warnings);
      expect(blocksOf(html)).toEqual(blocks);
    });

    it("reads a list written beside its item as nested, without a warning", () => {
      const html = "<ul><li>a</li>\n<ul><li>b</li></ul></ul>";
      expect(blocksOf(html)).toEqual([
        { type: "list", ordered: false, items: [{ content: [text("a")], lists: [list("b")] }] },
      ]);
      expect(warningsOf(html)).toEqual([]);
    });

    it("moves items deeper than three levels to the third, in order", () => {
      const source = "- 1\n  - 2\n    - 3\n      - 4\n        - 5\n    - 6";
      expect(
        renderRichEmail(
          { subject: "x", body: parseEmailContent(source, "markdown").document },
          "en",
        ).text,
      ).toBe("- 1\n  - 2\n    - 3\n    - 4\n    - 5\n    - 6");
      expect(warningsOf(source, "markdown")).toEqual(["list_flattened x2"]);
    });

    it.each([
      ["3. a\n4. b", "markdown", true],
      ['<ol start="0"><li>a</li></ol>', "html", true],
      ["<ol reversed><li>a</li></ol>", "html", true],
      ['<ol><li>a</li><li value="7">b</li></ol>', "html", true],
      ['<ol start="1"><li>a</li></ol>', "html", false],
    ] as const)("numbers %j from 1, with a warning when that changes it", (source, format, changes) => {
      expect(warningsOf(source, format)).toEqual(changes ? ["list_numbering_changed"] : []);
    });

    it("reports a table and struck text written in Markdown", () => {
      expect(warningsOf("|a|b|\n|-|-|\n|1|2|", "markdown")).toEqual(["table_flattened"]);
      expect(blocksOf("|a|b|\n|-|-|\n|1|2|", "markdown")).toEqual([
        paragraph(text("a | b")),
        paragraph(text("1 | 2")),
      ]);
      expect(warningsOf("~~a~~ b", "markdown")).toEqual(["formatting_removed s"]);
    });

    it("reports an unsafe link written in Markdown and keeps its text", () => {
      const source = "see [this](javascript:alert(1))";
      expect(warningsOf(source, "markdown")).toEqual(["link_unsupported javascript:alert(1)"]);
      expect(blocksOf(source, "markdown")).toEqual([paragraph(text("see this"))]);
    });

    it("keeps an image width that fits and reports one it cannot read", () => {
      const image = (width: string) => `<img src="${SRC}" alt="a" width="${width}">`;
      expect(blocksOf(["300", "120px", "900", "50%", "0"].map(image).join(""))).toEqual(
        [300, 120, 520, undefined, undefined].map((width) => ({
          type: "image",
          src: SRC,
          alt: "a",
          ...(width && { width }),
        })),
      );
      expect(warningsOf(image("50%"))).toEqual(["attribute_removed width"]);
    });

    it("shortens a long alternative text and says so", () => {
      const alt = "a".repeat(EMAIL_DOCUMENT_LIMITS.altLength + 1);
      expect(blocksOf(`<img src="${SRC}" alt="${alt}">`)).toMatchObject([{ alt: alt.slice(1) }]);
      expect(warningsOf(`<img src="${SRC}" alt="${alt}">`)).toEqual([
        `image_alt_shortened ${"a".repeat(80)}`,
      ]);
    });

    it("bounds the list and its details, and still counts everything", () => {
      const tags = Array.from({ length: 300 }, (_, index) => `<x${index}-${"y".repeat(100)}>a`);
      // Closed one by one, or the depth limit would stop it first.
      const html = tags.map((tag) => `${tag}</${tag.slice(1, -2)}>`).join("");
      const { warnings } = parseEmailContent(html, "html");
      expect(warnings).toHaveLength(51);
      expect(warnings.every(({ detail = "" }) => detail.length <= 80)).toBe(true);
      expect(warnings.reduce((sum, { count }) => sum + count, 0)).toBe(300);
    });

    it("uses every code it declares", () => {
      const sources = [
        "<hr><!-- x --><u style=a>a</u><h1>b</h1><table><td>c</table><ol start=2><li>d<ul><li>e</ul>f</ol>",
        `<ul><li><ul><li>a<img src="${SRC}" alt="${"a".repeat(251)}"></ul></ul><img src=x><img src=x alt=x>`,
        `<p><a href="${URL}">b</a></p><a href="${URL}"><img src="${SRC}" alt=c></a><a href=x>d</a>`,
      ];
      const codes = sources.flatMap((html) =>
        parseEmailContent(html, "html").warnings.map(({ code }) => code),
      );
      expect(new Set(codes)).toEqual(new Set(Object.values(EMAIL_CONTENT_WARNINGS)));
    });
  });

  describe("hostile input", () => {
    const HOSTILE = [
      "<script>alert(1)</script>",
      "<scr<script>ipt>alert(1)</script>",
      "<script/xss src=https://evil.example.com/x.js></script>",
      '<img src=x onerror="alert(1)">',
      `<img src="${SRC}" alt="a" onerror="alert(1)" srcset="javascript:alert(1)">`,
      `<img src="${SRC}" alt='"><script>alert(1)</script>'>`,
      '<img src="data:image/svg+xml,<svg onload=alert(1)>" alt="a">',
      "<svg><script>alert(1)</script></svg>",
      "<svg onload=alert(1)><a href='javascript:alert(1)'><text>a</text></a></svg>",
      "<svg><style><img src=x onerror=alert(1)></style></svg>",
      "<math><mtext><table><mglyph><style><!--</style><img title='--&gt;&lt;img src=x onerror=alert(1)&gt;'>",
      "<noscript><p title='</noscript><img src=x onerror=alert(1)>'></noscript>",
      '<a href="javascript:alert(1)">a</a>',
      '<a href=" &#106;ava&#x09;script&colon;alert(1)">a</a>',
      '<a href="java\nscript:alert(1)">a</a>',
      '<a href="\u0001javascript:alert(1)">a</a>',
      '<a href="data:text/html,<script>alert(1)</script>">a</a>',
      '<a href="vbscript:msgbox(1)">a</a>',
      '<a href="//evil.example.com">a</a>',
      '<a href="https://hackos.example.com@evil.example.com">a</a>',
      `<a href='https://example.com/"onmouseover="alert(1)'>a</a>`,
      '<a href="https://example.com" onclick="alert(1)" style="position:fixed">a</a>',
      '<form action="https://evil.example.com"><input name="p" value="a"><button formaction="javascript:alert(1)">a</button></form>',
      '<iframe src="https://evil.example.com" srcdoc="<script>alert(1)</script>"></iframe>',
      '<object data="x.swf"></object><embed src="x.swf"><applet code="x"></applet>',
      "<style>*{display:none}</style><link rel=stylesheet href=https://evil.example.com/x.css>",
      '<base href="https://evil.example.com/"><meta http-equiv="refresh" content="0;url=javascript:alert(1)">',
      '<div style="background:url(javascript:alert(1));position:fixed">a</div>',
      "<template><script>alert(1)</script></template>",
      "<!--[if mso]><script>alert(1)</script><![endif]-->",
      "<!--><img src=x onerror=alert(1)>-->",
      "<![CDATA[<script>alert(1)</script>]]>",
      "<?xml version='1.0'?><!DOCTYPE x [<!ENTITY e SYSTEM 'file:///etc/passwd'>]><p>&e;</p>",
      "<textarea><script>alert(1)</script></textarea><title><img src=x onerror=alert(1)></title>",
      "<xmp><script>alert(1)</script></xmp><plaintext><script>alert(1)</script>",
      "&lt;script&gt;alert(1)&lt;/script&gt;",
      "<p constructor='1' __proto__='2'><constructor>a</constructor><__proto__>b</__proto__></p>",
      "<img src=x alt=a onerror=alert(1)//",
      "</td></tr></table></body></html><script>alert(1)</script>",
    ];
    const HOSTILE_MARKDOWN = [
      "[a](javascript:alert(1))",
      "[a](<java\tscript:alert(1)>)",
      "[a][x]\n\n[x]: javascript:alert(1)",
      "<javascript:alert(1)>",
      "![a](data:image/svg+xml;base64,PHN2Zz4=)",
      `[a](${URL} "\\"onmouseover=\\"alert(1)")`,
      `!["onerror="alert(1)](${SRC})`,
      "`<script>alert(1)</script>`",
      "    <script>alert(1)</script>",
      '```"><script>alert(1)</script>\n<script>alert(1)</script>\n```',
    ];
    /** What the renderer itself can write, and nothing else. */
    const TAG =
      /<(?:\/?(?:h2|h3|p|ul|ol|li|a|strong|em|table|tr|td)|br\/|img)(?: (?:style|href|src|alt|width|target|rel|role|cellpadding|cellspacing|class|bgcolor)="[^"<>]*")*(?: \/)?>/g;

    it.each(
      [...HOSTILE, ...HOSTILE_MARKDOWN].flatMap((source) =>
        (["html", "markdown"] as const).map((format) => ({ source, format })),
      ),
    )("leaves nothing active of $source as $format", ({ source, format }) => {
      const { document } = parseEmailContent(`<p>start</p>\n\n${source}\n\n<p>end</p>`, format);
      expect(document.blocks[0]).toEqual(paragraph(text("start")));
      const { html } = renderRichEmail({ subject: "Subject", body: document }, "en");
      const start = html.indexOf("</h1>") + "</h1>".length;
      const body = html.slice(start, html.indexOf("</td>\n            </tr>", start));
      expect(body.replaceAll(TAG, "")).not.toMatch(/[<>]/);
      for (const [, address] of body.matchAll(/ (?:href|src)="([^"]*)"/g)) {
        expect(address).toMatch(/^https:\/\/(?:media\.|evil\.)?example\.com(?:\/|$)/);
      }
    });

    it("does not repeat a long address for each short reference to it", () => {
      const source = `[a]: https://example.com/${"a".repeat(2000)}\n\n${"[a] ".repeat(4000)}`;
      expect(failure(source, "markdown")).toBe("email_content_too_long");
    });

    it("keeps the useful text of a form and nothing of its controls", () => {
      const html =
        "<form><label>Name <input value=secret></label><select><option>one</select><button>Send</button></form>";
      expect(blocksOf(html)).toEqual([paragraph(text("Name Send"))]);
      expect(warningsOf(html)).toEqual([
        "formatting_removed form",
        "element_removed input",
        "element_removed select",
        "formatting_removed button",
      ]);
    });
  });

  describe("limits", () => {
    const REASON = {
      empty: "email_content_empty",
      long: "email_content_too_long",
      complex: "email_content_too_complex",
    };

    it("has copy for each refusal in every language", () => {
      for (const copy of [commonEs, commonGl, commonEn]) {
        for (const reason of Object.values(REASON))
          expect(copy).toHaveProperty(`apiError_${reason}`);
      }
    });

    it.each([
      "",
      " \n ",
      "<p></p>",
      "<script>a</script>",
      "<!-- a -->",
    ])("refuses %j, which has nothing to send", (source) => {
      expect(failure(source, "html")).toBe(REASON.empty);
      expect(failure(source, "markdown")).toBe(REASON.empty);
    });

    it.each(["markdown", "html"] as const)("takes %s up to its exact length", (format) => {
      const padded = (length: number) => "a".padEnd(length);
      expect(blocksOf(padded(EMAIL_CONTENT_LENGTH[format]), format)).toEqual([
        paragraph(text("a")),
      ]);
      expect(failure(padded(EMAIL_CONTENT_LENGTH[format] + 1), format)).toBe(REASON.long);
    });

    it.each([
      ["blocks", "<p>a</p>".repeat(EMAIL_DOCUMENT_LIMITS.blocks + 1)],
      ["parts of a block", "a<br>".repeat(EMAIL_DOCUMENT_LIMITS.inlinesPerBlock)],
      ["items", `<ul>${"<li>a</li>".repeat(EMAIL_DOCUMENT_LIMITS.itemsPerList + 1)}</ul>`],
      ["text", "a".repeat(EMAIL_DOCUMENT_LIMITS.documentLength)],
    ])("refuses too many %s instead of cutting the email", (_name, html) => {
      expect(failure(html, "html")).toBe(REASON.long);
    });

    const fill = (unit: string, format: EmailContentFormat) =>
      unit.repeat(Math.floor(EMAIL_CONTENT_LENGTH[format] / unit.length));

    it.each<[string, EmailContentFormat, string]>([
      ["nested elements", "html", fill("<div>", "html")],
      ["nested lists", "html", fill("<ul><li>", "html")],
      ["nested inline elements", "html", fill("<x>", "html")],
      ["empty elements", "html", fill("<br>", "html")],
      ["nested quotes", "markdown", fill("> ", "markdown")],
      ["nested quotes without spaces", "markdown", fill(">", "markdown")],
      ["nested lists on a line", "markdown", fill("+ ", "markdown")],
      ["nested emphasis", "markdown", "*a **b ".repeat(1400) + "b** a*".repeat(1400)],
    ])("stops at %s", (_name, format, source) => {
      expect(failure(source, format)).toBe(REASON.complex);
    });

    // Each of these kept another parser busy for seconds; past the test timeout it is a failure.
    it.each<[string, EmailContentFormat, string]>([
      ["emphasis left open", "markdown", fill("*a ", "markdown")],
      ["mixed emphasis", "markdown", "*a ".repeat(3300) + "*_".repeat(5000)],
      ["links left open", "markdown", fill("[a](", "markdown")],
      ["comments left open", "markdown", `a${fill("<!--", "markdown")}`.slice(1)],
      ["a quote read again on every line", "markdown", "> ".repeat(15) + "a\n".repeat(9000)],
      [
        "thousands of attributes",
        "html",
        `<p ${Array.from({ length: 15_000 }, (_, index) => `a${index}`).join(" ")}>`,
      ],
      ["formatting left open", "html", "<p><b><i>a</p>".repeat(6000)],
    ])("reads %s without repeating the work", (_name, format, source) => {
      expect(["no error", REASON.empty, REASON.long, REASON.complex]).toContain(
        failure(source, format),
      );
    });
  });
});
