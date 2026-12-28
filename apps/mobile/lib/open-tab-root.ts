import { type Href, router } from "expo-router";

/** H55: goes back to the tab's own first page. A push would stack a second one, with a back button. */
export function openTabRoot(href: Href): void {
  router.dismissTo(href);
}
