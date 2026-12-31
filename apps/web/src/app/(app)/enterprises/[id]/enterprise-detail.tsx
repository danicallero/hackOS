"use client";

// H43, H44, H73

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BackLink } from "@/components/common/back-link";
import { HeroBackdrop } from "@/components/common/hero-backdrop";
import { PageLayout } from "@/components/common/page-layout";
import { PageState } from "@/components/common/page-state";
import { SkeletonRecord } from "@/components/common/skeletons";
import { StaleDataNotice } from "@/components/common/stale-data-notice";
import { useCompanyRecord } from "@/components/company/company-data";
import { isNotFoundError } from "@/lib/api";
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

/** Keeps old `?tab=` links working; the portal, whose tabs use that name, calls it `section`. */
const SECTION_ANCHORS: Record<string, string> = {
  members: "enterprise-members",
  judges: "enterprise-members",
  stand: "enterprise-tags",
};

function useSectionLinks(loaded: boolean, canManage: boolean, param: "tab" | "section") {
  const router = useRouter();
  const section = useSearchParams().get(param);
  const handled = useRef(false);
  useEffect(() => {
    if (!loaded || !section || handled.current) return;
    handled.current = true;
    if (section === "invitations" && canManage) {
      router.replace("/users?view=invites");
      return;
    }
    const anchor = SECTION_ANCHORS[section] && document.getElementById(SECTION_ANCHORS[section]);
    if (anchor) {
      anchor.scrollIntoView({ block: "start" });
      anchor.focus({ preventScroll: true });
    }
    dropParam(param);
  }, [loaded, section, param, canManage, router]);
}

function dropParam(name: string) {
  const url = new URL(window.location.href);
  url.searchParams.delete(name);
  window.history.replaceState(window.history.state, "", url);
}

/** H73: opens the description from what is pending. */
function useDescriptionLink(loaded: boolean, open: () => void) {
  const requested = useSearchParams().get("edit") === "description";
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    if (!loaded || !requested) return;
    openRef.current();
    dropParam("edit");
  }, [loaded, requested]);
}

export function EnterpriseDetail({
  enterpriseId: id,
  embedded = false,
  backHref,
}: {
  enterpriseId: number;
  embedded?: boolean;
  backHref?: string;
}) {
  const { t } = useLocale();
  const canManage = useCan(CAPABILITIES.SPONSORS_MANAGE);
  const [dialog, setDialog] = useState<EnterpriseDialogKind | null>(null);
  const { open: dialogOpen, value: displayedDialog, key: dialogKey } = useOverlayPresence(dialog);

  const validId = Number.isFinite(id);
  // A failed background refetch keeps the loaded enterprise (#1012).
  const { data: enterprise, error, stale, staleError, refetch } = useCompanyRecord(id, validId);
  const shownError = error && (enterprise === null || isNotFoundError(error)) ? error : null;
  const notFound = !validId || isNotFoundError(shownError);
  const errorMsg = shownError ? apiErrorText(shownError, t, t("couldNotLoadEnterprise")) : "";
  useSectionLinks(Boolean(enterprise), canManage, embedded ? "section" : "tab");
  useDescriptionLink(Boolean(enterprise), () => setDialog("description"));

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
