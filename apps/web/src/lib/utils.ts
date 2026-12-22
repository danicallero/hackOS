import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Teach tailwind-merge the theme tokens so `rounded-control` and `rounded-button`
// override each other, `text-meta` is a size (not a colour that would drop
// `text-muted-foreground`), and `shadow-floating`/`z-overlay` replace their peers.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      radius: ["mark", "button", "control", "surface", "overlay", "frame"],
      spacing: ["control-xs", "control", "control-lg"],
      text: ["meta"],
      shadow: ["floating", "overlay"],
    },
    classGroups: {
      z: [{ z: ["raised", "sticky", "pinned", "nav", "overlay", "docked", "composer", "drag"] }],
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
