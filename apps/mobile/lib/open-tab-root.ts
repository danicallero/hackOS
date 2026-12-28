import { type Href, router } from "expo-router";

/**
 * H55: opens the tab on its own first page, with nothing to go back to. A push would stack a second
 * one, with a back button.
 */
export function openTabRoot(href: Href): void {
  // Expo Router's `dismissTo` closes the pages over the tabs but stays on the tab in front, and
  // `navigate` changes tab but adds to whatever that tab had open, which the last one closes.
  router.dismissTo(href);
  router.navigate(href);
  router.dismissTo(href);
}
