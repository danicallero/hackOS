import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Teach tailwind-merge the theme tokens so `rounded-control` and `rounded-button`
// override each other, and `shadow-floating`/`z-overlay` replace their peers. A `type-*` role replaces
// the size, weight and colour utilities before it; a utility after it still wins, as in the stylesheet.
const twMerge = extendTailwindMerge<"type-role" | "type-muted" | "type-prose">({
  extend: {
    theme: {
      radius: ["mark", "button", "control", "surface", "overlay", "frame"],
      spacing: ["control-xs", "control", "control-lg"],
      shadow: ["floating", "overlay"],
    },
    classGroups: {
      z: [{ z: ["raised", "sticky", "pinned", "nav", "overlay", "docked", "composer", "drag"] }],
      "type-role": [
        {
          type: ["page-title", "section-title", "subheading", "row-title", "label", "figure"],
        },
      ],
      "type-muted": ["type-meta"],
      "type-prose": ["type-prose"],
    },
    conflictingClassGroups: {
      "type-role": ["type-muted", "type-prose", "font-size", "leading", "font-weight"],
      "type-muted": ["type-role", "type-prose", "font-size", "leading", "text-color"],
      "type-prose": ["type-role", "type-muted", "font-size", "leading", "text-color", "max-w"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** One line of metadata: the parts that exist, comma separated, starting with a capital. */
export function metaLine(parts: readonly (string | null | undefined | false)[]) {
  const line = parts.filter(Boolean).join(", ");
  return line.charAt(0).toLocaleUpperCase() + line.slice(1);
}
