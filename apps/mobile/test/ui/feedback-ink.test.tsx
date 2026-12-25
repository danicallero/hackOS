import { RequestTimeoutError } from "@hackos/shared/request-timeout";
import { screen } from "@testing-library/react-native";
import type { ReactElement } from "react";
import type { ViewStyle } from "react-native";
import { StyleSheet } from "react-native";

jest.mock("@/lib/auth-client", () => ({ getSessionCookie: jest.fn() }));
jest.mock("@/lib/i18n", () => ({ useLocale: () => ({ t: (key: string) => key, language: "en" }) }));

import { AppActivityIndicator } from "@/components/app-activity-indicator";
import { BACKDROP_INK, InkContext, PAGE_INK } from "@/components/form-ink";
import { RequestFeedback } from "@/components/RequestFeedback";
import { SkeletonProfileHeader, SkeletonSection } from "@/components/skeleton";
import { InfoNotice } from "@/components/status-notice";
import { colors } from "@/theme/colors";
import { renderMobile } from "./render";

interface Node {
  props?: { style?: unknown; tintColor?: unknown; color?: unknown };
  children?: (Node | string)[] | null;
}

function coloursOf(node: Node | string | null): unknown[] {
  if (!node || typeof node === "string") return [];
  const style = StyleSheet.flatten(node.props?.style as ViewStyle) as
    | { color?: unknown; backgroundColor?: unknown }
    | undefined;
  return [
    style?.color,
    style?.backgroundColor,
    node.props?.color,
    node.props?.tintColor,
    ...(node.children ?? []).flatMap(coloursOf),
  ].filter((colour) => colour !== undefined && colour !== null);
}

/** What the system draws in the light scheme's own colours, which a wash swallows. */
const PAGE_ONLY = [
  ...Object.values(PAGE_INK),
  colors.accent,
  colors.destructive,
  colors.surface,
].map((colour) => JSON.stringify(colour));

const SHARED: [string, ReactElement][] = [
  ["a failed load", <RequestFeedback key="a" error={new Error("x")} onRetry={jest.fn()} />],
  [
    "a slow server",
    <RequestFeedback key="b" error={new RequestTimeoutError()} onRetry={jest.fn()} />,
  ],
  ["no connection", <RequestFeedback key="c" error={new TypeError("Network request failed")} />],
  ["a short wait", <RequestFeedback key="d" loading compact />],
  ["a long wait", <RequestFeedback key="e" loading />],
  ["a section on its way", <SkeletonSection key="f" title rows={3} />],
  ["a profile on its way", <SkeletonProfileHeader key="g" size={80} />],
  ["a note", <InfoNotice key="h" icon="lock.fill" text="x" />],
  ["a spinner", <AppActivityIndicator key="i" />],
];

it.each(SHARED)("%s takes the ink of the wash under it, in light mode (H55)", async (_name, ui) => {
  await renderMobile(<InkContext.Provider value={BACKDROP_INK}>{ui}</InkContext.Provider>);
  const drawn = coloursOf(screen.toJSON() as Node);
  expect(drawn.length).toBeGreaterThan(0);
  expect(
    drawn.map((colour) => JSON.stringify(colour)).filter((c) => PAGE_ONLY.includes(c)),
  ).toEqual([]);
});
