import { redirect } from "next/navigation";
import { personAttendanceHref } from "@/lib/logistics";

/** H22-H24: keeps the published URL. */
export default async function LogisticsPersonRedirect({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await params;
  redirect(personAttendanceHref(Number(userId)));
}
