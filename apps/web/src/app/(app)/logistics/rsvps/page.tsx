import { redirect } from "next/navigation";

/** Kept for shared links (H27, H59). */
export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { tab } = await searchParams;
  redirect(tab === "diets" ? "/schedule?view=diets" : "/schedule?view=rsvp");
}
