import { lexer, type Token, type Tokens } from "marked";
import type { ReactNode } from "react";
import { Linking, Platform, Text, View } from "react-native";
import { washSurface } from "@/components/activity-hero";
import { colors, radius, space, type } from "@/theme";
import { noTextShadow } from "@/theme/android-header";

const MONOSPACE = Platform.select({ ios: "Menlo", default: "monospace" });
const OPENABLE_LINK = /^(https?:|mailto:)/i;
const BODY = [noTextShadow, type.body, { color: colors.label, lineHeight: 25 }];

/** H45: Markdown drawn with native text, line breaks kept as typed. */
export function MarkdownText({ children }: { children: string }) {
  return <Blocks tokens={lexer(children, { breaks: true })} />;
}

function Blocks({ tokens }: { tokens: Token[] }) {
  return (
    <View style={{ gap: space.md }}>
      {tokens.map((token, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: parsed tokens have no identity and never reorder
        <Block key={index} token={token} />
      ))}
    </View>
  );
}

function Block({ token }: { token: Token }) {
  switch (token.type) {
    case "space":
      return null;
    case "heading": {
      const heading = token as Tokens.Heading;
      const size = heading.depth === 1 ? type.title2 : heading.depth === 2 ? type.title3 : null;
      return (
        <Text
          selectable
          accessibilityRole="header"
          style={[noTextShadow, size ?? type.headline, { color: colors.label }]}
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
              <Text style={[BODY, { color: colors.secondaryLabel, minWidth: space.lg }]}>
                {list.ordered ? `${Number(list.start || 1) + index}.` : "•"}
              </Text>
              <View style={{ flex: 1 }}>
                <Blocks tokens={item.tokens} />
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
            borderLeftColor: colors.separator,
            borderLeftWidth: space.xxs,
            paddingLeft: space.md,
          }}
        >
          <Blocks tokens={(token as Tokens.Blockquote).tokens} />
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
            style={[noTextShadow, type.footnote, { color: colors.label, fontFamily: MONOSPACE }]}
          >
            {(token as Tokens.Code).text}
          </Text>
        </View>
      );
    case "hr":
      return <View style={{ backgroundColor: colors.separator, height: 1 }} />;
    default: {
      const content = "tokens" in token && token.tokens ? inline(token.tokens) : token.raw.trim();
      return (
        <Text selectable style={BODY}>
          {content}
        </Text>
      );
    }
  }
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
          <Text
            // biome-ignore lint/suspicious/noArrayIndexKey: parsed tokens have no identity and never reorder
            key={index}
            accessibilityRole="link"
            onPress={() => void Linking.openURL(href)}
            style={{ color: colors.primaryAction }}
          >
            {children}
          </Text>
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
