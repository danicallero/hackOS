import { Text } from "react-native";

const BOLD = /\*\*(.+?)\*\*/g;
const BULLET = /^\s*[-*]\s+/;
const HEADING = /^#{1,6}\s+/;

function inline(line: string, key: number) {
  const parts: (string | { bold: string })[] = [];
  let last = 0;
  for (const match of line.matchAll(BOLD)) {
    if (match.index > last) parts.push(line.slice(last, match.index));
    parts.push({ bold: match[1] ?? "" });
    last = match.index + match[0].length;
  }
  if (last < line.length) parts.push(line.slice(last));
  return parts.map((part, index) =>
    typeof part === "string" ? (
      part
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: static split of one line
      <Text key={`${key}-${index}`} style={{ fontWeight: "700" }}>
        {part.bold}
      </Text>
    ),
  );
}

/** A description's bold, headings and bullets in one text, so it can be cut to a few lines. */
export function InlineMarkdown({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <>
      {lines.map((raw, index) => {
        const heading = HEADING.test(raw);
        const bullet = BULLET.test(raw);
        const body = raw.replace(HEADING, "").replace(BULLET, "");
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: lines never reorder
          <Text key={index} style={heading ? { fontWeight: "700" } : undefined}>
            {bullet ? "•  " : null}
            {inline(body, index)}
            {index < lines.length - 1 ? "\n" : null}
          </Text>
        );
      })}
    </>
  );
}
