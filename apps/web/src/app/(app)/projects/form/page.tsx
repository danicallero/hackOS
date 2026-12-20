import { redirect } from "next/navigation";

// The project form editor lives behind the Projects gear.
export default function ProjectFormPage() {
  redirect("/projects/settings?tab=form");
}
