import { redirect } from "next/navigation";
import { logisticsPersonHref } from "@/lib/logistics";

/** Kept for shared links: badge and presence live in the person's record (H22-H24). */
export default async function LogisticsPersonPage({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await params;
  redirect(logisticsPersonHref(Number(userId)));
}
