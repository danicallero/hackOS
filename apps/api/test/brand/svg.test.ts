import { describe, expect, it } from "vitest";
import { cleanSvg } from "../../src/modules/brand/svg.js";

const XMLNS =
  'xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" xmlns:ink="urn:ink"';
const svg = (body: string, attributes = 'viewBox="0 0 20 10"') =>
  `<?xml version="1.0"?><!DOCTYPE svg><svg ${XMLNS} ${attributes}>${body}</svg>`;
const cleaned = (body: string, attributes?: string) =>
  cleanSvg(svg(body, attributes))?.bytes.toString();
/** What is left between the root's tags. */
const inside = (body: string) => cleaned(body)?.replace(/^<svg[^>]*>|<\/svg>$/g, "");

describe("cleaning an SVG (#2138)", () => {
  it("leaves a drawing as it is", () => {
    const drawing =
      '<defs><style>.a &gt; .b{fill:#fff;clip-path:url(#c)}</style><clipPath id="c"><path d="M0 0h9"></path></clipPath></defs>' +
      '<g class="a" transform="scale(2)"><use xlink:href="#p" fill="url(\'#g\')"></use><text x="1">A &amp; B</text></g>';
    expect(inside(drawing)).toBe(drawing);
    expect(cleanSvg(svg(drawing))).toMatchObject({ width: 20, height: 10 });
  });

  it("gives the same bytes when it is cleaned again", () => {
    const once = cleaned('<path d="M0 0\nh9" fill="red"/><style><![CDATA[a>b{}]]></style>') ?? "";
    expect(cleanSvg(once)?.bytes.toString()).toBe(once);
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
    'href="https://example.com/a.svg#b"',
    'xlink:href="data:image/svg+xml;base64,AAAA"',
    'fill="url(https://example.com/a)"',
    'style="fill:url(//example.com)"',
    'style="fill:u\\72l(//example.com)"',
    'ink:label="Someone"',
  ])("leaves out the attribute %s", (attribute) => {
    expect(inside(`<use id="a" ${attribute}/>`)).toBe('<use id="a"></use>');
  });

  it("only keeps an image that is inside the file", () => {
    const own = '<image href="data:image/png;base64,iVBORw0="></image>';
    expect(inside(own)).toBe(own);
    expect(inside('<image href="https://example.com/a.png"/>')).toBe("<image></image>");
  });

  it.each([
    "@import 'https://example.com/a.css';",
    "a{fill:url(//example.com)}",
    "a{b:\\75rl(x)}",
  ])("empties a style with %s", (css) =>
    expect(inside(`<style>${css}</style>`)).toBe("<style></style>"));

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
    expect(cleanSvg(source)).toBeNull();
  });
});
