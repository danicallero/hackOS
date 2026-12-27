import type { TextStyle } from "./inline.js";

const BOLD_FROM = 600;
const WEIGHTS = new Map([
  ["normal", 400],
  ["bold", 700],
]);

/**
 * The bold and italic of a `style` attribute, and nothing else of it. Google Docs writes them only
 * there, and wraps all it copies in a `<b>` whose style says it is not bold.
 */
export function writtenStyle(css = ""): Pick<TextStyle, "bold" | "italic"> {
  const style: Pick<TextStyle, "bold" | "italic"> = {};
  for (const declaration of css.toLowerCase().split(";")) {
    const [property, value = ""] = declaration.split(":", 2).map((part) => part.trim());
    if (property === "font-weight") {
      const weight = WEIGHTS.get(value) ?? Number(value || Number.NaN);
      if (!Number.isNaN(weight)) style.bold = weight >= BOLD_FROM || undefined;
    }
    if (property === "font-style" && (value === "italic" || value === "normal")) {
      style.italic = value === "italic" || undefined;
    }
  }
  return style;
}
