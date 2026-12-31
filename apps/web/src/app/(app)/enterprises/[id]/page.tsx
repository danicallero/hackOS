"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { PageLayout } from "@/components/common/page-layout";
import { SkeletonRecord } from "@/components/common/skeletons";
import { useMyEnterprises } from "@/hooks/use-my-enterprises";
import { useCan, useSessionContext } from "@/lib/session";
import { sponsorLogisticsHref } from "@/lib/sponsor-logistics";
import { EnterpriseDetail } from "./enterprise-detail";

/** H73: a representative works on their company inside the portal, beside its other views. */
export default function EnterprisePage() {
  const id = Number(useParams<{ id: string }>().id);
  const canManage = useCan(CAPABILITIES.SPONSORS_MANAGE);
  const { me } = useSessionContext();
  const router = useRouter();
  const section = useSearchParams().get("tab");
  const represents = !canManage && Boolean(me?.isSponsorRep);
  const mine = useMyEnterprises({ enabled: represents });
  const own = represents && Boolean(mine.data?.some((company) => company.id === id));
  useEffect(() => {
    if (own)
      router.replace(
        `${sponsorLogisticsHref("company", id)}${section ? `&section=${encodeURIComponent(section)}` : ""}`,
      );
  }, [own, id, section, router]);
  if (own || (represents && !mine.data && !mine.error))
    return (
      <PageLayout>
        <SkeletonRecord />
      </PageLayout>
    );
  return <EnterpriseDetail enterpriseId={id} />;
}
