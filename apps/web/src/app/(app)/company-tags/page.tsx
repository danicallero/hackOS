import { redirect } from "next/navigation";

/** Kept for shared links: stands are a Companies view (object-first IA, #935). */
export default function CompanyTagsPage() {
  redirect("/enterprises?view=stands");
}
