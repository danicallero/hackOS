import * as Sharing from "expo-sharing";
import { findNodeHandle, type HostInstance, Platform } from "react-native";

/**
 * The control that opened a popover. iPad points its action and share sheets at it (HIG Popovers);
 * without one UIKit floats them in the middle or at the bottom of the window.
 */
export type PopoverAnchor = HostInstance | null | undefined;

export function anchorTag(anchor: PopoverAnchor): number | undefined {
  // The types only name class components; a host view is what React Native documents.
  const view = anchor as unknown as Parameters<typeof findNodeHandle>[0];
  return Platform.OS === "ios" && view ? (findNodeHandle(view) ?? undefined) : undefined;
}

function anchorRect(anchor: PopoverAnchor): Promise<Sharing.SharingOptions["anchor"]> {
  if (Platform.OS !== "ios" || !anchor) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    anchor.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
  });
}

export async function shareFile(
  uri: string,
  options: Omit<Sharing.SharingOptions, "anchor">,
  anchor: PopoverAnchor,
): Promise<void> {
  await Sharing.shareAsync(uri, { ...options, anchor: await anchorRect(anchor) });
}
