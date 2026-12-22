import { lexer, type Token, type Tokens } from "marked";
import type { ReactNode } from "react";
import { Linking, Platform, Text, View } from "react-native";
import { washSurface } from "@/components/activity-hero";
import { useInk } from "@/components/form-ink";
import { colors, radius, space, type } from "@/theme";
import { noTextShadow } from "@/theme/android-header";

const MONOSPACE = Platform.select({ ios: "Menlo", default: "monospace" });
const OPENABLE_LINK = /^(https?:|mailto:)/i;
const BODY = [noTextShadow, type.body, { lineHeight: 25 }];
const COMPACT_HEADING = { ...type.subhead, fontWeight: "600" } as const;

/** H45: line breaks are kept as typed. */
export function MarkdownText({
  children,
  compact = false,
}: {
  children: string;
  /** Inside a card or row, where headings must not outrank its title. */
  compact?: boolean;
}) {
  return <Blocks tokens={lexer(children, { breaks: true })} compact={compact} />;
}

function Blocks({ tokens, compact }: { tokens: Token[]; compact: boolean }) {
  return (
    <View style={{ gap: compact ? space.sm : space.md }}>
      {tokens.map((token, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: parsed tokens have no identity and never reorder
        <Block key={index} token={token} first={index === 0} compact={compact} />
      ))}
    </View>
  );
}

function Block({ token, first, compact }: { token: Token; first: boolean; compact: boolean }) {
  const ink = useInk();
  const body = compact
    ? [noTextShadow, type.subhead, { color: ink.secondaryLabel }]
    : [BODY, { color: ink.label }];
  switch (token.type) {
    case "space":
      return null;
    case "heading": {
      const heading = token as Tokens.Heading;
      const size = compact
        ? COMPACT_HEADING
        : heading.depth === 1
          ? type.title2
          : heading.depth === 2
            ? type.title3
            : type.headline;
      return (
        <Text
          selectable
          accessibilityRole="header"
          style={[
            noTextShadow,
            size,
            { color: ink.label, marginTop: first || compact ? 0 : space.md },
          ]}
        >
          {inline(heading.tokens)}
        </Text>
      );
    }
    case "list": {
      const list = token as Tokens.List;
      return (
        <View style={{ gap: space.xs }}>
          {list.items.map((item, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: parsed items have no identity and never reorder
            <View key={index} style={{ flexDirection: "row", gap: space.sm }}>
              <Text style={[body, { color: ink.secondaryLabel, minWidth: space.lg }]}>
                {list.ordered ? `${Number(list.start || 1) + index}.` : "•"}
              </Text>
              <View style={{ flex: 1 }}>
                <Blocks tokens={item.tokens} compact={compact} />
              </View>
            </View>
          ))}
        </View>
      );
    }
    case "blockquote":
      return (
        <View
          style={{
            borderLeftColor: ink.separator,
            borderLeftWidth: space.xxs,
            paddingLeft: space.md,
          }}
        >
          <Blocks tokens={(token as Tokens.Blockquote).tokens} compact={compact} />
        </View>
      );
    case "code":
      return (
        <View
          style={{
            backgroundColor: washSurface ?? colors.surface,
            borderRadius: radius.container,
            padding: space.md,
          }}
        >
          <Text
            selectable
            style={[noTextShadow, type.footnote, { color: ink.label, fontFamily: MONOSPACE }]}
          >
            {(token as Tokens.Code).text}
          </Text>
        </View>
      );
    case "hr":
      return <View style={{ backgroundColor: ink.separator, height: 1 }} />;
    default: {
      const content = "tokens" in token && token.tokens ? inline(token.tokens) : token.raw.trim();
      return (
        <Text selectable style={body}>
          {content}
        </Text>
      );
    }
  }
}

function Link({ href, children }: { href: string; children: ReactNode }) {
  const ink = useInk();
  return (
    <Text
      accessibilityRole="link"
      onPress={() => void Linking.openURL(href)}
      style={
        // The accent has no contrast on a form's coloured backdrop.
        ink.scheme
          ? { color: ink.label, textDecorationLine: "underline" }
          : { color: colors.primaryAction }
      }
    >
      {children}
    </Text>
  );
}

function inline(tokens: Token[]): ReactNode[] {
  return tokens.map((token, index) => {
    const children =
      "tokens" in token && token.tokens
        ? inline(token.tokens)
        : "text" in token
          ? token.text
          : token.raw;
    switch (token.type) {
      case "br":
        return "\n";
      case "strong":
      case "em":
      case "del":
      case "codespan":
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: parsed tokens have no identity and never reorder
          <Text key={index} style={INLINE_STYLES[token.type]}>
            {children}
          </Text>
        );
      case "link": {
        const { href } = token as Tokens.Link;
        if (!OPENABLE_LINK.test(href)) return children;
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: parsed tokens have no identity and never reorder
          <Link key={index} href={href}>
            {children}
          </Link>
        );
      }
      default:
        return children;
    }
  });
}

const INLINE_STYLES = {
  strong: { fontWeight: "700" },
  em: { fontStyle: "italic" },
  del: { textDecorationLine: "line-through" },
  codespan: { fontFamily: MONOSPACE },
} as const;
