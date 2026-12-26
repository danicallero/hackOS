import type { Box } from "../src/blocks/poster.js";

export const inside = (box: Box, area: Box) =>
  box.left >= area.left - 0.5 &&
  box.top >= area.top - 0.5 &&
  box.left + box.width <= area.left + area.width + 0.5 &&
  box.top + box.height <= area.top + area.height + 0.5;

export const overlap = (a: Box, b: Box) =>
  a.left < b.left + b.width &&
  b.left < a.left + a.width &&
  a.top < b.top + b.height &&
  b.top < a.top + a.height;

/** The weights a page loads and the ones its text asks for. */
export function fontWeights(html: string) {
  const loaded = new Set([...html.matchAll(/font-weight: (\d00); src/g)].map((match) => match[1]));
  const asked = [...html.matchAll(/font(?:: |-weight: )(\d00)[ ;]/g)].map((match) => match[1]);
  return { loaded, asked };
}
