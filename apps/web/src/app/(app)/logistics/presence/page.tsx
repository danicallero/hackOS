import { redirect } from "next/navigation";

/** Kept for shared links: accreditation, presence and certificates are People views (H22-H24). */
const VIEW_FOR_TAB: Record<string, string> = {
  overview: "presence",
  people: "accreditation",
  hours: "presence",
  certificates: "certificates",
};

export default async function PresencePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string | string[] }>;
}) {
  const { tab } = await searchParams;
  const view = (typeof tab === "string" && VIEW_FOR_TAB[tab]) || "accreditation";
  redirect(`/users?view=${view}`);
}
