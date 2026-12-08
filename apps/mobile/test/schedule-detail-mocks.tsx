import { Text } from "react-native";

/** Modules both activity detail suites replace the same way (H45). */
export const nativeFormSheet = {
  NativeFormSheet: ({ content }: { content: unknown }) => content,
};
export const activityHero = { ActivityBackdrop: () => null, ActivityHero: () => null };
export const markdownText = {
  MarkdownText: ({ children }: { children: string }) => <Text>{children}</Text>,
};
