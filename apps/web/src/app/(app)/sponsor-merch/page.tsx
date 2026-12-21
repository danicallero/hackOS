import { redirect } from "next/navigation";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";

/** H55: kept for shared links. */
export default async function SponsorMerchPage({
  searchParams,
}: {
  searchParams: Promise<{ company?: string | string[] }>;
}) {
  const { company } = await searchParams;
  redirect(sponsorLogisticsHref("merch", typeof company === "string" ? company : undefined));
}
