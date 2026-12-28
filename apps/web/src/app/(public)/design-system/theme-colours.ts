import type { MessageKey } from "@/lib/i18n";

/** What `theme.css` declares, as written: `var(--brand-ink)`, not the colour it ends up as. */
export type Declarations = ReadonlyMap<string, string>;
export interface ThemeDeclarations {
  light: Declarations;
  dark: Declarations;
}

const COLOUR = /^(?:#|rgba?\(|hsla?\(|oklch\(|oklab\(|color\(|color-mix\()/;
const REFERENCE = /var\((--[\w-]+)\)/g;

export const referencesOf = (value: string) => [
  ...new Set([...value.matchAll(REFERENCE)].map((match) => match[1])),
];

function isColour(value: string, theme: Declarations): boolean {
  if (COLOUR.test(value)) return true;
  const alias = /^var\((--[\w-]+)\)$/.exec(value)?.[1];
  const target = alias && theme.get(alias);
  return target ? isColour(target, theme) : false;
}

/** Reads the running stylesheet, so a token added to `theme.css` appears with no edit here. */
export function readTheme(sheets: Iterable<CSSStyleSheet>): ThemeDeclarations {
  const light = new Map<string, string>();
  const dark = new Map<string, string>();
  const visit = (rules: CSSRuleList, selector: string) => {
    for (const rule of rules) {
      if ("media" in rule) continue;
      const own = "selectorText" in rule ? String(rule.selectorText) : selector;
      const parts = own.split(",").map((part) => part.trim());
      const target = parts.includes(".light") ? light : own === ".dark" ? dark : null;
      if (target && "style" in rule) {
        const style = rule.style as CSSStyleDeclaration;
        for (const name of Array.from(style))
          if (name.startsWith("--")) target.set(name, style.getPropertyValue(name).trim());
      }
      if ("cssRules" in rule) visit(rule.cssRules as CSSRuleList, own);
    }
  };
  for (const sheet of sheets) {
    try {
      visit(sheet.cssRules, "");
    } catch (error) {
      // Browser extensions add cross-origin sheets, which are not readable.
      if (!(error instanceof DOMException)) throw error;
    }
  }
  return { light, dark };
}

/** What each token is for. A group whose tokens share one purpose says it once, in `use`. */
export const COLOUR_USES: Readonly<Record<string, MessageKey>> = {
  "--background": "dsColourUseBackground",
  "--card": "dsColourUseCard",
  "--popover": "dsColourUsePopover",
  "--muted": "dsColourUseMuted",
  "--accent": "dsColourUseAccent",
  "--row-hover": "dsColourUseRowHover",
  "--row-pressed": "dsColourUseRowPressed",
  "--foreground": "dsColourUseForeground",
  "--muted-foreground": "dsColourUseMutedForeground",
  "--primary": "dsColourUsePrimary",
  "--primary-foreground": "dsColourUsePrimaryForeground",
  "--destructive": "dsColourUseDestructive",
  "--border": "dsColourUseBorder",
  "--input": "dsColourUseInput",
  "--ring": "dsColourUseRing",
  "--success": "dsColourUseSuccess",
  "--warning": "dsColourUseWarning",
  "--info": "dsColourUseInfo",
  "--gold-surface": "dsColourUseGoldSurface",
  "--on-gold-surface": "dsColourUseOnGoldSurface",
  "--highlight": "dsColourUseHighlight",
  "--print": "dsColourUsePrint",
  "--print-dark": "dsColourUsePrintDark",
  "--scrim": "dsColourUseScrim",
  "--on-scrim": "dsColourUseOnScrim",
};

export const COLOUR_GROUPS: readonly {
  id: string;
  title: MessageKey;
  match: RegExp;
  use?: MessageKey;
}[] = [
  {
    id: "palette",
    title: "designSystemColorPalette",
    match: /^--brand-/,
    use: "dsColourUsePalette",
  },
  {
    id: "surfaces",
    title: "designSystemColorSurfaces",
    match: /^--(?:background|card|popover|muted|accent|row-(?:hover|pressed))$/,
  },
  {
    id: "text",
    title: "designSystemColorText",
    match: /^--(?:foreground|muted-foreground)$/,
  },
  {
    id: "actions",
    title: "designSystemColorActions",
    match: /^--(?:primary|destructive|border|input|ring)(?:-foreground)?$/,
  },
  { id: "status", title: "designSystemColorStatus", match: /^--(?:success|warning|info|gold)$/ },
  {
    id: "charts",
    title: "designSystemColorCharts",
    match: /^--chart-/,
    use: "dsColourUseCharts",
  },
  {
    id: "schedule",
    title: "designSystemColorSchedule",
    match: /^--schedule-/,
    use: "dsColourUseSchedule",
  },
  { id: "highlight", title: "designSystemColorHighlight", match: /^--highlight$/ },
  { id: "media", title: "designSystemColorMedia", match: /^--(?:print|scrim|on-scrim)/ },
  {
    id: "buttons",
    title: "designSystemColorButtonStates",
    match: /^--button-/,
    use: "dsColourUseButtons",
  },
  { id: "other", title: "designSystemColorOther", match: /./ },
];

export interface ColourToken {
  name: string;
  /** Tokens its value is built from, in either theme. Empty when the value is its own. */
  from: string[];
}

export function colourGroups({ light, dark }: ThemeDeclarations) {
  const tokens: ColourToken[] = [...light]
    .filter(([, value]) => isColour(value, light))
    .map(([name, value]) => ({
      name,
      from: [...new Set([...referencesOf(value), ...referencesOf(dark.get(name) ?? "")])],
    }));
  return COLOUR_GROUPS.map((group) => ({
    ...group,
    tokens: tokens.filter(
      (token) => COLOUR_GROUPS.find(({ match }) => match.test(token.name)) === group,
    ),
  })).filter((group) => group.tokens.length > 0);
}
