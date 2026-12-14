import { redirect } from "next/navigation";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";

/** Kept for shared links: the merchandising sheet is a view of sponsor Logistics (H55). */
export default async function SponsorMerchPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string | string[] }>;
}) {
  const { company } = await searchParams;
  redirect(sponsorLogisticsHref("merch", typeof company === "string" ? company : undefined));
}
