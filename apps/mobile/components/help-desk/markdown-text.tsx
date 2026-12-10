import { Text } from "react-native";
import { colors, type } from "@/theme";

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

/** A request's text with its bold lead-ins, headings and bullets, as one clampable Text. */
export function MarkdownText({
  text,
  numberOfLines,
  onTextLayout,
}: {
  text: string;
  numberOfLines?: number;
  onTextLayout?: (event: { nativeEvent: { lines: unknown[] } }) => void;
}) {
  const lines = text.split("\n");
  return (
    <Text
      selectable
      numberOfLines={numberOfLines}
      onTextLayout={onTextLayout}
      style={{ ...type.body, color: colors.label }}
    >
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
    </Text>
  );
}
