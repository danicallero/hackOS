import { type SaxesAttributeNS, SaxesParser } from "saxes";

const SVG = "http://www.w3.org/2000/svg";
const XLINK = "http://www.w3.org/1999/xlink";

/** Drawing only: nothing that runs, moves, links or holds another document. */
const ELEMENTS = new Set([
  ...["svg", "g", "defs", "symbol", "use", "title", "desc", "style"],
  ...["path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "image"],
  ...["text", "tspan", "textPath", "clipPath", "mask", "pattern", "marker"],
  ...["linearGradient", "radialGradient", "stop", "filter"],
  ...["feBlend", "feColorMatrix", "feComponentTransfer", "feComposite", "feConvolveMatrix"],
  ...["feDiffuseLighting", "feDisplacementMap", "feDistantLight", "feDropShadow", "feFlood"],
  ...["feFuncA", "feFuncB", "feFuncG", "feFuncR", "feGaussianBlur", "feMerge", "feMergeNode"],
  ...["feMorphology", "feOffset", "fePointLight", "feSpecularLighting", "feSpotLight"],
  ...["feTile", "feTurbulence"],
]);

const OWN_REFERENCE = /url\(\s*(?:#[^\s"'()]*|"#[^"')]*"|'#[^"')]*')\s*\)/gi;
/** A backslash can spell any of the others. */
const REACHES_OUT = /url\s*\(|@import|image-set|image\s*\(|src\s*\(|expression|javascript:|\\/i;
const EMBEDDED_IMAGE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=\s]+$/;

const staysInside = (css: string) => !REACHES_OUT.test(css.replace(OWN_REFERENCE, ""));

export interface CleanSvg {
  bytes: Buffer;
  /** Of its view box. */
  width: number;
  height: number;
}

const escaped = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

/** Leaving it out would change the drawing without anybody knowing, so the file is refused. */
class ReachesOut extends Error {}

const isLink = ({ uri, local }: SaxesAttributeNS) =>
  local === "href" && (uri === "" || uri === XLINK);
/** Neither an event, nor the notes of an editor. */
const isDrawing = ({ uri, local }: SaxesAttributeNS) => uri === "" && !/^(on|data-)/i.test(local);

/** The attributes that draw the element, once it is known that none of them reaches out. */
function drawingAttributes(element: string, attributes: SaxesAttributeNS[]): SaxesAttributeNS[] {
  const kept = attributes.filter((attribute) => isLink(attribute) || isDrawing(attribute));
  for (const attribute of kept) {
    const { value } = attribute;
    const isInside = isLink(attribute)
      ? value.startsWith("#") || (element === "image" && EMBEDDED_IMAGE.test(value))
      : staysInside(value);
    if (!isInside) throw new ReachesOut();
  }
  return kept;
}

function viewBoxOf(attributes: Record<string, SaxesAttributeNS>): number[] | null {
  const read = (name: string) => attributes[name]?.value.trim() ?? "";
  const lengths = ["width", "height"].map((name) => /^([\d.]+)(px)?$/.exec(read(name))?.[1]);
  const box = read("viewBox") ? read("viewBox").split(/[\s,]+/) : ["0", "0", ...lengths];
  const [left = Number.NaN, top = Number.NaN, width = Number.NaN, height = Number.NaN] =
    box.map(Number);
  const isDrawable = box.length === 4 && [left, top, width, height].every(Number.isFinite);
  return isDrawable && width > 0 && height > 0 ? [left, top, width, height] : null;
}

/**
 * #2138: the same drawing written again with only what draws it: scripts, events and links are left
 * out. One that loads something from outside the file, or could, is not cleaned but refused.
 */
export function cleanSvg(source: string): CleanSvg | { problem: "unreadable" | "reaches_out" } {
  const written: string[] = [];
  /** The text of the style being read: it is judged whole. */
  let style: string | null = null;
  /** How many elements deep inside one that is left out. */
  let skipped = 0;
  let size: { width: number; height: number } | null = null;

  const parser = new SaxesParser({ xmlns: true });
  parser.on("error", (error) => {
    throw error;
  });
  parser.on("opentag", ({ local, uri, attributes }) => {
    // A style holds text only: an element in it would split what is judged whole.
    if (skipped > 0 || style !== null || uri !== SVG || !ELEMENTS.has(local)) {
      skipped += 1;
      return;
    }
    const kept = drawingAttributes(local, Object.values(attributes)).map(
      ({ uri: from, local: name, value }) => [from === XLINK ? "xlink:href" : name, value],
    );
    if (written.length === 0) {
      const box = local === "svg" ? viewBoxOf(attributes) : null;
      if (!box) throw new Error("The root is not an SVG with a size");
      size = { width: box[2] as number, height: box[3] as number };
      if (!attributes.viewBox) kept.push(["viewBox", box.join(" ")]);
      kept.unshift(["xmlns", SVG], ["xmlns:xlink", XLINK]);
    }
    const list = kept.map(([name, value]) => ` ${name}="${attributeValue(value ?? "")}"`);
    written.push(`<${local}${list.join("")}>`);
    if (local === "style") style = "";
  });
  const onText = (text: string) => {
    if (skipped > 0 || written.length === 0) return;
    if (style === null) written.push(escaped(text));
    else style += text;
  };
  parser.on("text", onText);
  parser.on("cdata", onText);
  parser.on("closetag", ({ local }) => {
    if (skipped > 0) {
      skipped -= 1;
      return;
    }
    if (local === "style") {
      if (style && !staysInside(style)) throw new ReachesOut();
      written.push(escaped(style ?? ""));
      style = null;
    }
    written.push(`</${local}>`);
  });
  try {
    parser.write(source).close();
  } catch (error) {
    return { problem: error instanceof ReachesOut ? "reaches_out" : "unreadable" };
  }
  if (!size) return { problem: "unreadable" };
  return { bytes: Buffer.from(written.join("")), ...(size as Omit<CleanSvg, "bytes">) };
}

/** A parser turns a bare line break inside an attribute into a space. */
const attributeValue = (value: string) =>
  escaped(value).replaceAll('"', "&quot;").replaceAll("\n", "&#10;").replaceAll("\t", "&#9;");
