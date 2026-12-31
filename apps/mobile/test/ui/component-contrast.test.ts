/**
 * Every text and symbol of the app against what it is painted on, in both appearances on both
 * platforms (H55). The minimums are those of WCAG 2.2, 1.4.3 and 1.4.11, which Apple and Android
 * ask for too: 4.5:1 for text, 3:1 for large text and for symbols.
 */

import { BACKDROP_INK, type Ink, PAGE_INK } from "@/components/form-ink";
import { type } from "@/theme";
import { agree, type Choice, type Painted, readColours, type When } from "../component-contrast";
import { countIn, parse, sources } from "../source-files";
import { androidPalette, type Palette, type Scheme } from "./android-palette";
import { painted, type Rgb, ratio } from "./contrast";
import { iosColor } from "./ios-palette";

const DIRECTORIES = ["app", "components"];
const PAGE = ["colors.background", "colors.surface", "colors.elevatedSurface"];

/** The text greys of iPhone are Apple's own, which it adapts for Increase Contrast. (#1167, #1948) */
const APPLE_GREY =
  /^colors\.(secondaryLabel|tertiaryLabel|placeholder|wash\w+Label|washPlaceholder)$/;
/** Neither standard asks anything of a control that cannot be used. */
const UNUSABLE = /disabled|unavailable/i;
/** The row already says that it opens. */
const DISCLOSURE = /chevron/;
/** Ink for a wash or a photo: when neither is a fill in the same file, `wash-contrast` holds it. */
const OVER_ART =
  /^colors\.(onBackdrop|onStage|onPhoto|accentText)|^(white|#fff|rgba\(255, ?255, ?255)/i;

const inkTokens = (ink: Ink) =>
  Object.fromEntries(
    Object.entries(Object.getOwnPropertyDescriptors(ink)).map(([name, { get, value }]) => [
      name,
      get ? `colors.${/colors\)?\.(\w+)/.exec(get.toString())?.[1]}` : String(value),
    ]),
  );
const INKS = { PAGE_INK: inkTokens(PAGE_INK), BACKDROP_INK: inkTokens(BACKDROP_INK) };
type InkName = keyof typeof INKS;

/** `ink` is one of the two sets, and which one also answers `ink.scheme ? … : …`. */
function withInk(choices: Choice[], name: InkName): Choice[] {
  const dark = name === "BACKDROP_INK";
  const asked: When = { "ink.scheme": dark, 'ink.scheme === "dark"': dark };
  return choices
    .filter((choice) => agree(choice.when, asked))
    .map((choice) => {
      const [table, token] = choice.color.split(".");
      const ink = table === "ink" ? INKS[name] : INKS[table as InkName];
      return ink && token ? { ...choice, color: ink[token] } : choice;
    });
}

interface Weak {
  line: number;
  pair: string;
  ratio: number;
}

function weakest(item: Painted, value: (color: string) => string, exempt?: RegExp): Weak[] {
  if (item.symbol && DISCLOSURE.test(item.symbol)) return [];
  const large = item.size >= 24 || (item.bold && item.size >= 19);
  const minimum = item.symbol !== null || large ? 3 : 4.5;
  const weak: Weak[] = [];
  for (const name of Object.keys(INKS) as InkName[]) {
    for (const ink of withInk(item.choices, name)) {
      if (ink.color === "transparent") continue;
      if (item.symbol === null && exempt?.test(ink.color)) continue;
      const holds = Object.entries(ink.when).flatMap(([key, on]) => (on ? [key] : []));
      if (holds.some((key) => UNUSABLE.test(key) || DISCLOSURE.test(key))) continue;
      let grounds: { color: string; rgb: Rgb | null; when: When }[] = PAGE.map((color) => ({
        color,
        rgb:
          OVER_ART.test(ink.color) || name === "BACKDROP_INK"
            ? null
            : painted(value(color), [0, 0, 0]),
        when: ink.when,
      }));
      for (const fill of item.grounds.toReversed()) {
        grounds = grounds.flatMap((under) => {
          // A card for a page with a wash, which a sheet never has.
          if (fill.some(({ color }) => color === "colors.washCard") && under.color === PAGE[2])
            return [];
          const fitting = withInk(fill, name).filter((choice) => agree(choice.when, under.when));
          if (fitting.length === 0) return [under];
          return fitting.map((choice) => {
            const color = value(choice.color);
            const when = { ...under.when, ...choice.when };
            if (color === "transparent") return { ...under, when };
            const seeThrough = color.startsWith("rgba");
            return {
              color: seeThrough ? `${choice.color} over ${under.color}` : choice.color,
              rgb: seeThrough && !under.rgb ? null : painted(color, under.rgb ?? [0, 0, 0]),
              when,
            };
          });
        });
      }
      for (const ground of grounds) {
        // The page's own fill under white ink has the art drawn between the two.
        if (!ground.rgb || (OVER_ART.test(ink.color) && PAGE.includes(ground.color))) continue;
        const contrast = ratio(painted(value(ink.color), ground.rgb), ground.rgb);
        if (contrast < minimum)
          weak.push({ line: item.line, pair: `${ink.color} on ${ground.color}`, ratio: contrast });
      }
    }
  }
  return weak.filter(({ pair }, index) => weak.findIndex((one) => one.pair === pair) === index);
}

const appearances = (["light", "dark"] as const).flatMap((scheme: Scheme) => {
  const android = androidPalette(scheme);
  const token = (color: string) => color.slice("colors.".length) as keyof Palette;
  const named = (color: string) => color.startsWith("colors.");
  return [
    {
      name: `iPhone, ${scheme}`,
      value: (color: string) => (named(color) ? iosColor(token(color), scheme) : color),
      exempt: APPLE_GREY,
    },
    {
      name: `Android, ${scheme}`,
      value: (color: string) => (named(color) ? String(android[token(color)]) : color),
      exempt: undefined,
    },
  ];
});

const [, , iPhoneDark] = appearances;
const judge = (code: string, { value, exempt } = appearances[0]) =>
  readColours(parse(code), type).painted.flatMap((item) => weakest(item, value, exempt));

describe("the contrast of every component (H55)", () => {
  const files = sources(DIRECTORIES).map(({ path, tree }) => ({
    path,
    items: readColours(tree, type).painted,
  }));

  it.each(appearances)("holds the minimum on $name", ({ value, exempt }) => {
    const weak = files.flatMap(({ path, items }) =>
      items
        .flatMap((item) => weakest(item, value, exempt))
        .map((found) => `${path}:${found.line} ${found.pair}, ${found.ratio.toFixed(1)}:1`),
    );
    expect(weak).toEqual([]);
  });

  it("reads most of the app", () => {
    expect(files.flatMap(({ items }) => items).length).toBeGreaterThan(400);
  });
});

describe("what the check above can see (H55)", () => {
  it("a colour too close to its fill, and not one that is far from it", () => {
    const text = (color: string) =>
      `<View style={{ backgroundColor: colors.warningFill }}><Text style={{ color: ${color} }} /></View>`;
    expect(judge(text("colors.warningText"))).toHaveLength(1);
    expect(judge(text("colors.onBadge"))).toEqual([]);
  });

  it("the table a hook of the file gives, even when it is named like the page's ink", () => {
    const hook = (color: string) => `
      function useTones() { const ink = useInk(); return { mark: ${color} }; }
      function Mark() {
        const ink = useTones();
        return <View style={{ backgroundColor: colors.warningFill }}><Text style={{ color: ink.mark }} /></View>;
      }`;
    expect(judge(hook("colors.warningText"))).toHaveLength(1);
    expect(judge(hook("colors.onBadge"))).toEqual([]);
  });

  it("a symbol needs less than a text", () => {
    const fill = "<View style={{ backgroundColor: colors.accent }}>";
    expect(judge(`${fill}<Text style={{ color: colors.accentText }} /></View>`)).toHaveLength(1);
    expect(judge(`${fill}<SymbolView tintColor={colors.accentText} /></View>`)).toEqual([]);
  });

  it("the two sides of one condition are never paired", () => {
    const row = (color: string) =>
      `<View style={{ backgroundColor: on ? colors.label : colors.surface }}><Text style={{ color: ${color} }} /></View>`;
    expect(judge(row("on ? colors.surface : colors.label"))).toEqual([]);
    expect(judge(row("on ? colors.label : colors.surface"))).toHaveLength(2);
  });

  it("a colour kept in a constant, and the fill behind a see-through one", () => {
    const code = `function Row() {
      const ink = colors.interactiveText;
      return <View style={[{ backgroundColor: colors.accentFill }]}>
        <View style={{ backgroundColor: colors.hover }}><Text style={{ color: ink }} /></View>
      </View>;
    }`;
    expect(judge(code)[0]?.pair).toBe(
      "colors.interactiveText on colors.hover over colors.accentFill",
    );
  });

  it("skips what neither standard asks for", () => {
    expect(judge("<Text style={{ color: disabled ? colors.separator : colors.label }} />")).toEqual(
      [],
    );
    expect(judge('<SymbolView name="chevron.right" tintColor={colors.separator} />')).toEqual([]);
  });

  it("an `ink` that is not the app's, instead of measuring another colour", () => {
    const row = (source: string, color: string) =>
      readColours(
        parse(
          `function Row() { const ink = ${source}; return <Text style={{ color: ${color} }} />; }`,
        ),
        type,
      ).unread.length;
    expect(row("useInk()", "ink.secondaryLabel")).toBe(0);
    expect(row("useMemo(() => ({ ...washInk(), card }), [card])", "ink.label")).toBe(0);
    expect(row("useDialColors()", "ink.secondary")).toBe(1);
    expect(row("useDialColors()", "ink.label")).toBe(1);
    expect(row("useInk()", "ink.secondary")).toBe(1);
  });

  it("the dark appearance on its own", () => {
    const code = "<Text style={{ color: '#5a5a5e' }} />";
    expect(judge(code)).toEqual([]);
    expect(judge(code, iPhoneDark)).not.toEqual([]);
  });
});

/**
 * Colours that arrive from a prop, a function or an animation, which the source alone does not tell.
 * Take a token of `fixed-colors-contrast` where one is chosen, or name the colour in the component.
 */
it("no new colour hides from the check (H55)", () => {
  expect(countIn(DIRECTORIES, (tree) => readColours(tree, type).unread.length)).toEqual({
    "components/activity-hero.tsx": 3,
    "components/activity-scanner-screen.tsx": 3,
    "components/ambient-hero.tsx": 4,
    "components/app-activity-indicator.tsx": 1,
    "components/app-refresh-control.tsx": 2,
    "components/app-sheet.tsx": 1,
    "components/auth-backdrop.tsx": 1,
    "components/avatar-suction.tsx": 3,
    "components/burst.tsx": 1,
    "components/company-celebration.tsx": 1,
    "components/date-time-field.tsx": 2,
    "components/glass-backdrop.tsx": 1,
    "components/glass-icon-button.tsx": 3,
    "components/glass-view.tsx": 2,
    "components/header-actions.tsx": 3,
    "components/help-desk/availability-timeline.tsx": 4,
    "components/help-desk/surface.tsx": 2,
    "components/kind-badged.tsx": 1,
    "components/native-ui.tsx": 8,
    "components/notification-row.tsx": 2,
    "components/opaque-router-tabs.tsx": 1,
    "components/person-avatar.tsx": 1,
    "components/photo-carousel.tsx": 1,
    "components/presence-management.tsx": 1,
    "components/profile-page.tsx": 2,
    "components/project-cover.tsx": 1,
    "components/project-ui.tsx": 4,
    "components/queue-place.tsx": 3,
    "components/reveal-overlay.tsx": 1,
    "components/router-tabs.tsx": 6,
    "components/scanner-code-card.tsx": 2,
    "components/scanner-queue-button.tsx": 2,
    "components/schedule-swipe-row.tsx": 1,
    "components/schedule-timeline.tsx": 2,
    "components/sheet-scaffold.tsx": 2,
    "components/skeleton.tsx": 1,
    "components/swipe-action-row.tsx": 1,
    "components/sync-queue-screen.tsx": 1,
    "components/top-edge-blur.tsx": 2,
    "components/upgrade-required-screen.tsx": 1,
    "components/winner-card.tsx": 1,
    "components/winner-medal.tsx": 4,
  });
});
