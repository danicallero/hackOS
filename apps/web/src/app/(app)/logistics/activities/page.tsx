import { redirect } from "next/navigation";

/** Kept for shared links: scans per activity are the Programme's Attendance view (H25, H26). */
export default function ActivitiesPage() {
  redirect("/schedule?view=attendance");
}
