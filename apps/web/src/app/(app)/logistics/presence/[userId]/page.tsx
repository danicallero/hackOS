import { redirect } from "next/navigation";
import { personAttendanceHref } from "@/lib/logistics";

/** H22-H24: the person record owns badge and presence; this published URL forwards there. */
export default async function LogisticsPersonRedirect({
  params,
}: {
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await params;
  redirect(personAttendanceHref(Number(userId)));
}
