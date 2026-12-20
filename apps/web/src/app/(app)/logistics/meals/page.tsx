import { redirect } from "next/navigation";

// Kept for bookmarks: meal and activity scans are the Programme's Attendance view (H25).
export default function MealsPage() {
  redirect("/schedule?view=attendance");
}
