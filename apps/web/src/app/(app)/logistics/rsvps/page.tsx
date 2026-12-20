import { redirect } from "next/navigation";

/** Kept for shared links: RSVP and diets are a Programme view (H27, H59). */
export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { tab } = await searchParams;
  redirect(tab === "diets" ? "/schedule?view=rsvp&tab=diets" : "/schedule?view=rsvp");
}
