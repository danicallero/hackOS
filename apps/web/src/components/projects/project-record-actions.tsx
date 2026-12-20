"use client";
import { CAPABILITIES } from "@hackos/shared/capabilities";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { useSessionContext } from "@/lib/session";

/** H18/H21: the gallery links to the authorized workspace, never an editor by default. */
export function ProjectRecordActions({
  id,
  isMember,
  canInspect,
}: {
  id: number;
  isMember: boolean;
  canInspect: boolean;
}) {
  const { t } = useLocale();
  // A representative or room judge inspects the project; only project staff manage it (H55).
  const manages = useSessionContext().canAny(
    CAPABILITIES.PROJECTS_READ,
    CAPABILITIES.PROJECTS_EDIT,
  );
  if (!canInspect && !isMember) return null;
  return (
    <Button asChild>
      <Link href={canInspect ? `/projects/${id}` : `/my-project/${id}`}>
        {t(canInspect && manages ? "manageProjects" : "viewProject")}
      </Link>
    </Button>
  );
}
