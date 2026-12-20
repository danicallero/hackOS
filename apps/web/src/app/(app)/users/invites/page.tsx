import { redirect } from "next/navigation";

/** Kept for shared links: invitations are a People view (object-first IA, H10). */
export default function InvitationsPage() {
  redirect("/users?view=invites");
}
