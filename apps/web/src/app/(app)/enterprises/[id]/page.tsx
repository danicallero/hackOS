"use client";

// H43, H44, H73

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BackLink } from "@/components/common/back-link";
import { HeroBackdrop } from "@/components/common/hero-backdrop";
import { PageLayout } from "@/components/common/page-layout";
import { PageState } from "@/components/common/page-state";
import { SkeletonRecord } from "@/components/common/skeletons";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { useLiveQuery } from "@/hooks/use-live-query";
import { api, isNotFoundError } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { companyAmbient } from "@/lib/company";
import type { Enterprise } from "@/lib/enterprises";
import { useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { EnterpriseDialog, type EnterpriseDialogKind } from "./enterprise-dialogs";
import { EnterpriseAbout, EnterpriseHeader } from "./enterprise-header";
import { EnterpriseOverview } from "./enterprise-overview";
import { EnterpriseProperties } from "./enterprise-properties";
import { MembersCard } from "./members-card";
import { StandTagsCard } from "./stand-tags-card";

/** Keeps old `?tab=` links working. */
const TAB_ANCHORS: Record<string, string> = {
  members: "enterprise-members",
  judges: "enterprise-members",
  stand: "enterprise-tags",
};

function useOldTabLinks(loaded: boolean, canManage: boolean, enabled = true) {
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
    const anchor = TAB_ANCHORS[tab] && document.getElementById(TAB_ANCHORS[tab]);
    if (anchor) {
      anchor.scrollIntoView({ block: "start" });
      anchor.focus({ preventScroll: true });
    }
    const url = new URL(window.location.href);
    url.searchParams.delete("tab");
    window.history.replaceState(window.history.state, "", url);
  }, [enabled, loaded, tab, canManage, router]);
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
  // A failed background refetch keeps the loaded enterprise (#1012).
  const {
    data: enterprise,
    error,
    stale,
    staleError,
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
  useOldTabLinks(Boolean(enterprise), canManage, !embedded);

  if (validId && !shownError && !enterprise) {
    return (
      <>
        {embedded && backHref && (
          <BackLink href={backHref} label={t("companies")} useOrigin={false} />
        )}
        <SkeletonRecord />
      </>
    );
  }

  if (!validId || shownError || !enterprise) {
    return (
      <PageState
        art={notFound ? "lost" : "unplugged"}
        title={notFound ? t("enterpriseNotFoundTitle") : t("couldNotLoadEnterprise")}
        description={errorMsg || t("enterpriseNotLoadedDesc")}
        back={
          backHref
            ? { href: backHref, label: t("companies") }
            : canManage
              ? { href: "/enterprises", label: t("enterprises") }
              : undefined
        }
        error={shownError}
        onRetry={notFound ? undefined : () => refetch()}
      />
    );
  }

  const record = (
    <EnterpriseRecord
      enterprise={enterprise}
      canManage={canManage}
      stale={stale}
      staleError={staleError}
      refetch={refetch}
      setDialog={setDialog}
      embedded={embedded}
      backHref={backHref}
      backLabel={t("companies")}
    />
  );

  return (
    <>
      {embedded ? (
        <div className="space-y-(--page-section-gap)">{record}</div>
      ) : (
        <PageLayout>{record}</PageLayout>
      )}
      {displayedDialog && (
        <EnterpriseDialog
          key={dialogKey}
          open={dialogOpen}
          kind={displayedDialog}
          enterprise={enterprise}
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
  staleError,
  refetch,
  setDialog,
  embedded,
  backHref,
  backLabel,
}: {
  enterprise: Enterprise;
  canManage: boolean;
  stale: boolean;
  staleError: unknown;
  refetch: () => Promise<unknown>;
  setDialog: (kind: EnterpriseDialogKind | null) => void;
  embedded: boolean;
  backHref?: string;
  backLabel: string;
}) {
  return (
    <>
      <HeroBackdrop
        ambient={companyAmbient({
          logoUrl: enterprise.logo_url,
          logoNegativeUrl: enterprise.logo_negative_url,
        })}
        className="space-y-(--space-within-section)"
        stays={false}
      >
        <EnterpriseHeader
          enterprise={enterprise}
          canManage={canManage}
          onEdit={setDialog}
          headingLevel={embedded ? 2 : 1}
          backHref={backHref}
          backLabel={backLabel}
          embedded={embedded}
        />
        {stale && <StaleDataNotice error={staleError} onRetry={() => refetch()} />}
      </HeroBackdrop>
      <div className="relative z-raised">
        <EnterpriseOverview
          enterprise={enterprise}
          canManage={canManage}
          about={
            (enterprise.description_i18n ?? enterprise.description) ? (
              <EnterpriseAbout enterprise={enterprise} onEdit={setDialog} />
            ) : undefined
          }
          properties={
            <EnterpriseProperties enterprise={enterprise} canManage={canManage} onSaved={refetch} />
          }
          onAddDescription={() => setDialog("description")}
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
