import { redirect } from "next/navigation";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";

/** Kept for shared links: the challenge sheet is a view of sponsor Logistics (H55). */
export default async function ChallengesPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string | string[] }>;
}) {
  const { company } = await searchParams;
  redirect(sponsorLogisticsHref("challenges", typeof company === "string" ? company : undefined));
}
