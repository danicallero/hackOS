import { Text } from "react-native";

/** H45: shared by both activity detail suites. */
export const nativeFormSheet = {
  NativeFormSheet: ({ content }: { content: unknown }) => content,
};
export const activityHero = { ActivityBackdrop: () => null, ActivityHero: () => null };
export const markdownText = {
  MarkdownText: ({ children }: { children: string }) => <Text>{children}</Text>,
};
