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

const OWN_REFERENCE = /url\(\s*(["']?)#[^"')]*\1\s*\)/gi;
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

function isSafe(element: string, { uri, local, value }: SaxesAttributeNS): boolean {
  if (local === "href" && (uri === "" || uri === XLINK)) {
    return value.startsWith("#") || (element === "image" && EMBEDDED_IMAGE.test(value));
  }
  return uri === "" && !/^on/i.test(local) && staysInside(value);
}

function viewBoxOf(attributes: Record<string, SaxesAttributeNS>): number[] | null {
  const read = (name: string) => attributes[name]?.value.trim() ?? "";
  const lengths = ["width", "height"].map((name) => /^([\d.]+)(px)?$/.exec(read(name))?.[1]);
  const box = read("viewBox") ? read("viewBox").split(/[\s,]+/) : ["0", "0", ...lengths];
  const [left = NaN, top = NaN, width = NaN, height = NaN] = box.map(Number);
  const isDrawable = box.length === 4 && [left, top, width, height].every(Number.isFinite);
  return isDrawable && width > 0 && height > 0 ? [left, top, width, height] : null;
}

/**
 * #2138: the same drawing written again with only what draws it. Scripts, events, links and
 * anything loaded from outside the file are left out. Null when it is not an SVG that can be read.
 */
export function cleanSvg(source: string): CleanSvg | null {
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
    if (skipped > 0 || uri !== SVG || !ELEMENTS.has(local)) {
      skipped += 1;
      return;
    }
    const kept = Object.values(attributes)
      .filter((attribute) => isSafe(local, attribute))
      .map(({ uri: from, local: name, value }) => [from === XLINK ? "xlink:href" : name, value]);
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
      if (style && staysInside(style)) written.push(escaped(style));
      style = null;
    }
    written.push(`</${local}>`);
  });
  try {
    parser.write(source).close();
  } catch {
    return null;
  }
  return size && { bytes: Buffer.from(written.join("")), ...(size as Omit<CleanSvg, "bytes">) };
}

/** A parser turns a bare line break inside an attribute into a space. */
const attributeValue = (value: string) =>
  escaped(value).replaceAll('"', "&quot;").replaceAll("\n", "&#10;").replaceAll("\t", "&#9;");
