import { redirect } from "next/navigation";

// H46: reviews live in the projects table; the old list URL and the
// challenge records' `?challenge=` deep links keep working.
export default async function ReviewsRedirect({
  searchParams,
}: {
  searchParams: Promise<{ challenge?: string | string[] }>;
}) {
  const { challenge } = await searchParams;
  const id = Array.isArray(challenge) ? challenge[0] : challenge;
  redirect(id ? `/projects?challenge=${encodeURIComponent(id)}` : "/projects");
}
