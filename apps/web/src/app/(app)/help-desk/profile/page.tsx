import { redirect } from "next/navigation";

/** H61: the helper profile is published under Mentoring in My profile. */
export default function HelperProfileRedirect() {
  redirect("/settings/profile?tab=mentoring");
}
