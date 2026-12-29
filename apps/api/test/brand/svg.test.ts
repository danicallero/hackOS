import { describe, expect, it } from "vitest";
import { cleanSvg } from "../../src/modules/brand/svg.js";

const XMLNS =
  'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:ink="urn:ink"';
const svg = (body: string, attributes = 'viewBox="0 0 20 10"') =>
  `<?xml version="1.0"?><!DOCTYPE svg><svg ${XMLNS} ${attributes}>${body}</svg>`;
const written = (source: string) => {
  const result = cleanSvg(source);
  return "problem" in result ? result.problem : result.bytes.toString();
};
const cleaned = (body: string, attributes?: string) => written(svg(body, attributes));
/** What is left between the root's tags. */
const inside = (body: string) => cleaned(body).replace(/^<svg[^>]*>|<\/svg>$/g, "");

describe("cleaning an SVG (#2138)", () => {
  it("leaves a drawing as it is", () => {
    const drawing =
      '<defs><style>.a &gt; .b{fill:#fff;clip-path:url(#c)}</style><clipPath id="c"><path d="M0 0h9"></path></clipPath></defs>' +
      '<g class="a" transform="scale(2)"><use xlink:href="#p" fill="url(\'#g\')"></use><text x="1">A &amp; B</text></g>';
    expect(inside(drawing)).toBe(drawing);
    expect(cleanSvg(svg(drawing))).toMatchObject({ width: 20, height: 10 });
  });

  it("gives the same bytes when it is cleaned again", () => {
    const once = cleaned('<path d="M0 0\nh9" fill="red"/><style><![CDATA[a>b{}]]></style>');
    expect(written(once)).toBe(once);
  });

  it.each([
    ["a script", "<script>alert(1)</script>"],
    [
      "another document",
      "<foreignObject><b xmlns='http://www.w3.org/1999/xhtml'>x</b></foreignObject>",
    ],
    ["an animation", '<animate attributeName="href" to="javascript:alert(1)"/>'],
    ["a link and what it holds", '<a href="https://example.com"><path d="M0 0"/></a>'],
    ["an editor's notes", "<ink:view><path d='M0 0'/></ink:view>"],
  ])("leaves out %s", (_name, body) => {
    expect(inside(`${body}<g></g>`)).toBe("<g></g>");
  });

  it.each([
    'onload="alert(1)"',
    'ink:label="Someone"',
    'data-name="Layer \\1"',
  ])("leaves out the attribute %s", (attribute) => {
    expect(inside(`<use id="a" ${attribute}/>`)).toBe('<use id="a"></use>');
  });

  it("keeps an image that is inside the file", () => {
    const own = '<image href="data:image/png;base64,iVBORw0="></image>';
    expect(inside(own)).toBe(own);
  });

  it.each([
    '<use href="https://example.com/a.svg#b"/>',
    '<use xlink:href="data:image/svg+xml;base64,AAAA"/>',
    '<image href="https://example.com/a.png"/>',
    '<path fill="url(https://example.com/a)"/>',
    '<path style="fill:url(//example.com)"/>',
    '<path style="fill:u\\72l(//example.com)"/>',
    "<style>@import 'https://example.com/a.css';</style>",
    "<style>a{fill:url(//example.com)}</style>",
    "<style>a{b:\\75rl(x)}</style>",
    "<style><style/>@import url(https://example.com/a.css);</style>",
    "<style>@im<g/>port 'https://example.com/a.css';</style>",
  ])("refuses one that reaches out with %s", (body) => {
    expect(cleaned(body)).toBe("reaches_out");
  });

  it.each(["url( #a )", "url('#a b')", "URL(#a)"])("keeps the reference %s", (reference) => {
    expect(inside(`<g fill="${reference}"></g>`)).toBe(`<g fill="${reference}"></g>`);
  });

  it.each([
    ["spaces", `url(#${" ".repeat(200_000)}`],
    ["references", "url(#".repeat(40_000)],
  ])("refuses an unclosed reference with many %s without stalling", (_name, value) => {
    const start = performance.now();
    expect(cleaned(`<g fill="${value}"/>`)).toBe("reaches_out");
    expect(performance.now() - start).toBeLessThan(1_000);
  });

  it("keeps only the text of a style", () => {
    expect(inside("<style>a{}<style>b{}</style><g/>c{}</style>")).toBe("<style>a{}c{}</style>");
  });

  it("takes the size from its measures when it has no view box", () => {
    expect(cleanSvg(svg("", 'width="30px" height="15"'))).toMatchObject({ width: 30, height: 15 });
    expect(cleaned("", 'width="30px" height="15"')).toContain('viewBox="0 0 30 15"');
  });

  it.each([
    ["no size", svg("", "")],
    ["an empty size", svg("", 'viewBox="0 0 0 10"')],
    ["an entity of its own", svg("&boom;")],
    ["another root", "<html xmlns='http://www.w3.org/1999/xhtml'/>"],
    ["an SVG inside another root", `<html>${svg("").slice(36)}</html>`],
    ["no namespace", '<svg viewBox="0 0 1 1"/>'],
    ["nothing", ""],
  ])("refuses one with %s", (_name, source) => {
    expect(cleanSvg(source)).toEqual({ problem: "unreadable" });
  });
});
