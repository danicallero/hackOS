import { redirect } from "next/navigation";

// H22: desk scanning lives in the mobile app; old bookmarks land on the roster.
export default function AccreditationPage() {
  redirect("/logistics/presence?tab=people");
}
