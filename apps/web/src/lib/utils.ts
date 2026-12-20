import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Teach tailwind-merge the theme tokens so `rounded-control` and `rounded-button`
// override each other, `text-meta` is a size (not a colour that would drop
// `text-muted-foreground`), and `shadow-floating`/`z-overlay` replace their peers.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      radius: ["mark", "button", "control", "surface", "overlay", "frame"],
      text: ["meta"],
      shadow: ["floating", "overlay"],
    },
    classGroups: {
      z: [{ z: ["raised", "sticky", "pinned", "nav", "overlay", "docked", "composer", "drag"] }],
    },
  },
});

/** Merge Tailwind class lists, letting later classes win conflicts. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
