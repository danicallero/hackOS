import { screen } from "@testing-library/react-native";
import { Dimensions, StyleSheet, type ViewStyle } from "react-native";

type Span = { left: number; right: number };
const NONE: Span = { left: 0, right: 0 };

const inset = (span: Span, by: Span): Span => ({
  left: span.left + by.left,
  right: span.right - by.right,
});
const overlap = (a: Span, b: Span): Span => ({
  left: Math.max(a.left, b.left),
  right: Math.min(a.right, b.right),
});
const edges = (style: ViewStyle, kind: "margin" | "padding"): Span => {
  const both = style[`${kind}Horizontal`] ?? style[kind] ?? 0;
  return {
    left: Number(style[`${kind}Left`] ?? style[`${kind}Start`] ?? both),
    right: Number(style[`${kind}Right`] ?? style[`${kind}End`] ?? both),
  };
};

/**
 * H55: the horizontal stretch of the window a view paints, after every cap, padding and clip
 * above it. `page` is the padding the route's `contentStyle` adds, which a component test has not.
 */
export function paintedSpan(testID: string, windowWidth: number, page: Span = NONE): Span {
  const target = screen.getByTestId(testID);
  const chain = [target];
  for (let node = target.parent; node; node = node.parent) chain.unshift(node);

  let clip: Span = { left: 0, right: windowWidth };
  let box = clip;
  let content = inset(clip, page);
  let centred = false;
  const enter = (style: ViewStyle, clips: boolean) => {
    let next: Span;
    if (style.position === "absolute") {
      next = inset(box, { left: Number(style.left ?? 0), right: Number(style.right ?? 0) });
    } else {
      next = inset(content, edges(style, "margin"));
      const cap = typeof style.maxWidth === "number" ? style.maxWidth : Number.POSITIVE_INFINITY;
      const spare = Math.max(0, next.right - next.left - cap);
      const lead = style.alignSelf === "center" || centred ? spare / 2 : 0;
      next = inset(next, { left: lead, right: spare - lead });
    }
    if (clips) clip = overlap(clip, next);
    box = next;
    content = inset(next, edges(style, "padding"));
    centred = style.alignItems === "center";
  };
  let container = false;
  for (const node of chain) {
    if (typeof node.type !== "string") continue;
    // The view a scroll view puts around its children is the content container, already entered.
    if (container) {
      container = false;
      continue;
    }
    const style: ViewStyle = StyleSheet.flatten(node.props.style) ?? {};
    const scrolls = "contentContainerStyle" in node.props;
    enter(style, scrolls || style.overflow === "hidden");
    if (scrolls) enter(StyleSheet.flatten(node.props.contentContainerStyle) ?? {}, false);
    container = scrolls;
  }
  return overlap(clip, box);
}

/** A folded iPhone Duo: its outer display and the side column the route's `contentStyle` pads. */
export const FOLDED_DUO = { width: 466, page: { left: 0, right: 84 } };

/** Sets the window's width for the test that calls it. */
export function windowWidth(width: number) {
  const before = Dimensions.get("window");
  const metrics = { ...before, height: 678, width };
  Dimensions.set({ window: metrics, screen: metrics });
  return () => Dimensions.set({ window: before, screen: before });
}
