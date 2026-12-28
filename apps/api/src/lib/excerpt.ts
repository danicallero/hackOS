/** The first words of a text on one line, for what has room for about two lines of it. */
export function excerpt(text: string, characters = 140): string {
  const flat = [...text.replace(/\s+/g, " ").trim()];
  if (flat.length <= characters) return flat.join("");
  const cut = flat.slice(0, characters).join("");
  const lastSpace = cut.lastIndexOf(" ");
  return `${lastSpace > 0 ? cut.slice(0, lastSpace) : cut}…`;
}
