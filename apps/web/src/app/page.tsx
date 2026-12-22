import type { Metadata } from "next";
import { PublicPage } from "@/components/public/public-page";
import { INDEXABLE_ROBOTS } from "@/lib/metadata";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  robots: INDEXABLE_ROBOTS,
};

export default function RootPage() {
  return <PublicPage />;
}
