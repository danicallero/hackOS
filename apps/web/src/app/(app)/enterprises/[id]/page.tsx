"use client";

// A company on one page (H43, H44, H73): everything is read here, short edits
// open in dialogs.

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BackLink } from "@/components/common/back-link";
import { ContextualError } from "@/components/common/contextual-error";
import { EmptyState } from "@/components/common/empty-state";
import { HeroBackdrop } from "@/components/common/hero-backdrop";
import { PageLayout } from "@/components/common/page-layout";
import { SkeletonRecord } from "@/components/common/skeletons";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { useLiveQuery } from "@/hooks/use-live-query";
import { ApiError, api, isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { companyAmbient } from "@/lib/company";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import type { Enterprise } from "../shared";
import { EnterpriseDialog, type EnterpriseDialogKind } from "./enterprise-dialogs";
import { EnterpriseAbout, EnterpriseHeader } from "./enterprise-header";
import { EnterpriseOverview } from "./enterprise-overview";
import { MembersCard } from "./members-card";
import { StandTagsCard } from "./stand-tags-card";

/** Old `?tab=` links land on the section, or the dialog, that replaced the tab. */
const TAB_ANCHORS: Record<string, string> = {
  members: "enterprise-members",
  judges: "enterprise-members",
  stand: "enterprise-tags",
};

function useOldTabLinks(
  loaded: boolean,
  canManage: boolean,
  openDetails: () => void,
  enabled = true,
) {
  const router = useRouter();
  const tab = useSearchParams().get("tab");
  const handled = useRef(false);
  useEffect(() => {
    if (!enabled || !loaded || !tab || handled.current) return;
    handled.current = true;
    if (tab === "invitations" && canManage) {
      router.replace("/users?view=invites");
      return;
    }
    if (tab === "profile" || tab === "overview") openDetails();
    const anchor = TAB_ANCHORS[tab] && document.getElementById(TAB_ANCHORS[tab]);
    if (anchor) {
      anchor.scrollIntoView({ block: "start" });
      anchor.focus({ preventScroll: true });
    }
    const url = new URL(window.location.href);
    url.searchParams.delete("tab");
    window.history.replaceState(window.history.state, "", url);
  }, [enabled, loaded, tab, canManage, openDetails, router]);
}

export default function EnterpriseDetailPage({
  enterpriseId,
  embedded = false,
  backHref,
}: {
  enterpriseId?: number;
  embedded?: boolean;
  backHref?: string;
} = {}) {
  const { t } = useLocale();
  const params = useParams<{ id: string }>();
  const id = enterpriseId ?? Number(params.id);
  const canManage = useCan(CAPABILITIES.SPONSORS_MANAGE);
  const [dialog, setDialog] = useState<EnterpriseDialogKind | null>(null);
  const { open: dialogOpen, value: displayedDialog, key: dialogKey } = useOverlayPresence(dialog);

  const validId = Number.isFinite(id);
  // Soft, in-place refresh when another admin edits this enterprise elsewhere.
  // A failed background refetch keeps the loaded enterprise (#1012).
  const {
    data: enterprise,
    error,
    stale,
    refetch,
  } = useLiveQuery(
    (signal) => api.get<Enterprise>(`/api/enterprises/${id}`, { signal }),
    domainScope(SSE_TOPICS.SPONSORS),
    [EVENTS.DOMAIN_CHANGED],
    { enabled: validId, resourceKey: ["enterprise", id] },
  );
  const shownError = error && (enterprise === null || isNotFoundError(error)) ? error : null;
  const notFound = !validId || isNotFoundError(shownError);
  const errorMsg = shownError ? apiErrorText(shownError, t, t("couldNotLoadEnterprise")) : "";
  const [openDetails] = useState(() => () => setDialog("details"));
  useOldTabLinks(Boolean(enterprise), canManage, openDetails, !embedded);

  if (validId && !shownError && !enterprise) {
    return (
      <>
        {embedded && backHref && <BackLink href={backHref} label={t("enterprises")} />}
        <SkeletonRecord />
      </>
    );
  }

  if (!validId || shownError || !enterprise) {
    if (!notFound) {
      const transient =
        !(shownError instanceof ApiError) || shownError.status === 429 || shownError.status >= 500;
      return (
        <>
          {embedded && backHref && <BackLink href={backHref} label={t("enterprises")} />}
          <ContextualError
            message={errorMsg || t("couldNotLoadEnterprise")}
            onRetry={transient ? () => refetch() : undefined}
          />
        </>
      );
    }
    return (
      <div className="space-y-6">
        <BackLink
          href={embedded && backHref ? backHref : "/enterprises"}
          label={t("enterprises")}
        />
        <EmptyState
          art="warning"
          title={t("enterpriseNotFoundTitle")}
          description={errorMsg || t("enterpriseNotLoadedDesc")}
        />
      </div>
    );
  }

  return (
    <>
      {embedded ? (
        <div className="space-y-(--page-section-gap)">
          <EnterpriseRecord
            enterprise={enterprise}
            canManage={canManage}
            stale={stale}
            refetch={refetch}
            setDialog={setDialog}
            backHref={backHref}
          />
        </div>
      ) : (
        <PageLayout>
          <HeroBackdrop
            ambient={companyAmbient({
              logoUrl: enterprise.logo_url,
              logoNegativeUrl: enterprise.logo_negative_url,
            })}
            className="space-y-(--page-section-gap)"
          >
            <EnterpriseHeader enterprise={enterprise} canManage={canManage} onEdit={setDialog} />
            {stale && <StaleDataNotice onRetry={() => refetch()} />}
            <EnterpriseAbout enterprise={enterprise} onEdit={setDialog} />
          </HeroBackdrop>
          <div className="relative z-raised">
            <EnterpriseOverview
              enterprise={enterprise}
              canManage={canManage}
              members={
                <MembersCard
                  enterpriseId={enterprise.id}
                  canManage={canManage}
                  representativeLimit={enterprise.representative_limit}
                />
              }
              tags={
                canManage ? (
                  <StandTagsCard
                    enterpriseId={enterprise.id}
                    enterpriseName={enterprise.name}
                    scannable={enterprise.stand_scannable}
                    onScannableChange={() => refetch()}
                  />
                ) : undefined
              }
            />
          </div>
        </PageLayout>
      )}
      {displayedDialog && (
        <EnterpriseDialog
          key={dialogKey}
          open={dialogOpen}
          kind={displayedDialog}
          enterprise={enterprise}
          canManage={canManage}
          onClose={() => setDialog(null)}
          onSaved={() => refetch()}
        />
      )}
    </>
  );
}

function EnterpriseRecord({
  enterprise,
  canManage,
  stale,
  refetch,
  setDialog,
  backHref,
}: {
  enterprise: Enterprise;
  canManage: boolean;
  stale: boolean;
  refetch: () => void;
  setDialog: (kind: EnterpriseDialogKind | null) => void;
  backHref?: string;
}) {
  return (
    <>
      <HeroBackdrop
        ambient={companyAmbient({
          logoUrl: enterprise.logo_url,
          logoNegativeUrl: enterprise.logo_negative_url,
        })}
        className="space-y-(--page-section-gap)"
      >
        <EnterpriseHeader
          enterprise={enterprise}
          canManage={canManage}
          onEdit={setDialog}
          headingLevel={2}
          backHref={backHref}
        />
        {stale && <StaleDataNotice onRetry={() => refetch()} />}
        <EnterpriseAbout enterprise={enterprise} onEdit={setDialog} />
      </HeroBackdrop>
      <div className="relative z-raised">
        <EnterpriseOverview
          enterprise={enterprise}
          canManage={canManage}
          members={
            <MembersCard
              enterpriseId={enterprise.id}
              canManage={canManage}
              representativeLimit={enterprise.representative_limit}
            />
          }
          tags={
            canManage ? (
              <StandTagsCard
                enterpriseId={enterprise.id}
                enterpriseName={enterprise.name}
                scannable={enterprise.stand_scannable}
                onScannableChange={() => refetch()}
              />
            ) : undefined
          }
        />
      </div>
    </>
  );
}
