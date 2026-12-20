import { redirect } from "next/navigation";

export default function AccreditationPage() {
  redirect("/users?view=accreditation");
}
