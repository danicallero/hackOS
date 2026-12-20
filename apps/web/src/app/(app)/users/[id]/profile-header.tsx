"use client";

// Profile identity header and the account-removal action it exposes (H10).

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { DotsThreeIcon } from "@phosphor-icons/react/dist/csr/DotsThree";
import { IdentificationCardIcon } from "@phosphor-icons/react/dist/csr/IdentificationCard";
import { UserMinusIcon } from "@phosphor-icons/react/dist/csr/UserMinus";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { BackLink } from "@/components/common/back-link";
import { IconButton } from "@/components/common/icon-button";
import { PageHeader } from "@/components/common/page-header";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLiveReload } from "@/hooks/use-live-reload";
import { useIsMobile } from "@/hooks/use-mobile";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { logisticsPersonHref } from "@/lib/logistics";
import {
  type AccountRemovalEligibility,
  accountRemovalIdempotencyKey,
  accountRemovalRequest,
} from "@/lib/privacy-removal";
import { invalidateServerState } from "@/lib/server-state";
import { useCan, useMe } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { UserDetail } from "@/lib/types";
import { fullName, roleDisplayName } from "./shared";
import { UserPhoto } from "./user-photo";

export function ProfileHeader({
  user,
  onPhotoChanged,
  nav,
}: {
  user: UserDetail;
  onPhotoChanged: () => unknown;
  nav?: React.ReactNode;
}) {
  const { t } = useLocale();
  // R017: at narrow width the actions stay beside the title instead of
  // wrapping onto a row of their own: one icon for Accredit alone, or a
  // "More actions" menu once account removal joins it.
  const isMobile = useIsMobile();
  const removal = useAccountRemoval(user);
  const accreditHref = logisticsPersonHref(user.id);
  const narrowActions = removal.canDelete ? (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton label={t("moreActions")} variant="outline">
            <DotsThreeIcon aria-hidden="true" />
          </IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild>
            <Link href={accreditHref}>
              <IdentificationCardIcon aria-hidden="true" />
              {t("accredit")}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            variant="destructive"
            disabled={removal.loading || !removal.eligibility}
            onSelect={() => removal.setOpen(true)}
          >
            <UserMinusIcon aria-hidden="true" />
            {removal.label}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <DeleteAccountButton user={user} removal={removal} dialogOnly />
    </>
  ) : (
    <IconButton asChild label={t("accredit")} variant="outline">
      <Link href={accreditHref}>
        <IdentificationCardIcon aria-hidden="true" />
      </Link>
    </IconButton>
  );
  return (
    <>
      <PageHeader
        context={<BackLink href="/users" label={t("users")} />}
        // Narrow screens keep the actions beside the title and give the view nav its own row.
        className="flex-row flex-wrap items-start justify-between gap-2 [&>[data-slot=action-group]]:shrink-0 max-md:[&>div:has(>[role=navigation])]:order-last max-md:[&>div:has(>[role=navigation])]:basis-full"
        leading={<UserPhoto user={user} onChanged={onPhotoChanged} />}
        title={fullName(user)}
        nav={nav}
        meta={
          <>
            <span className="text-muted-foreground truncate text-sm">{user.email}</span>
            <StatusBadge tone={user.emailVerified ? "success" : "warning"}>
              {user.emailVerified ? t("verified") : t("unverified")}
            </StatusBadge>
            <span className="text-muted-foreground text-sm">
              {t("colRole")}: {roleDisplayName(user.visibleRoleName, t)}
            </span>
            {user.badgeId && (
              <span className="text-muted-foreground font-mono text-xs">
                {t("badgeIdInline", { id: user.badgeId })}
              </span>
            )}
          </>
        }
        secondaryActions={
          isMobile ? (
            narrowActions
          ) : (
            <>
              <Button asChild variant="outline" size="sm">
                <Link href={accreditHref}>
                  <IdentificationCardIcon aria-hidden="true" className="size-4" />
                  {t("accredit")}
                </Link>
              </Button>
              <DeleteAccountButton user={user} removal={removal} />
            </>
          )
        }
      />
      {isMobile && <RemovalAlerts removal={removal} />}
    </>
  );
}

type AccountRemoval = ReturnType<typeof useAccountRemoval>;

/** Removal eligibility and the confirmed request, for admin:all only (H10). */
function useAccountRemoval(user: UserDetail) {
  const { t } = useLocale();
  const router = useRouter();
  const me = useMe();
  const canDelete = useCan(CAPABILITIES.ADMIN_ALL) && me?.id !== user.id;
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const eligibilityKey = ["users", user.id, "removal-eligibility"] as const;
  const {
    data: eligibility,
    loading,
    error,
    reload,
  } = useServerResource(
    eligibilityKey,
    (signal) =>
      api.get<AccountRemovalEligibility>(`/api/users/${user.id}/removal-eligibility`, { signal }),
    { enabled: canDelete },
  );
  useLiveReload(domainScope(SSE_TOPICS.IDENTITY), [EVENTS.DOMAIN_CHANGED], reload, {
    enabled: canDelete,
  });
  useLiveReload(domainScope(SSE_TOPICS.LOGISTICS), [EVENTS.LOGISTICS_PRESENCE_SCAN], reload, {
    enabled: canDelete,
  });
  const eligibilityError = error ? t("removalEligibilityUnavailable") : null;

  async function remove() {
    if (!eligibility) return;
    setPending(true);
    try {
      const request = accountRemovalRequest(user.id, eligibility.action);
      const headers = {
        "Idempotency-Key": accountRemovalIdempotencyKey(eligibility.action),
      };
      const result =
        request.method === "DELETE"
          ? await api.delete<{ status: string }>(request.path, { headers })
          : await api.post<{ status: string }>(request.path, undefined, { headers });
      const message =
        result.status === "pending_exit"
          ? eligibility.action === "anonymize"
            ? t("accountAnonymizePendingExit")
            : t("accountRemovalPendingExit")
          : result.status !== "completed"
            ? t("accountRemovalPending")
            : eligibility.action === "delete"
              ? t("accountDeleted")
              : t("accountAnonymized");
      if (result.status !== "completed")
        toast.info(message, { compactTitle: t("toastCloseAccount") });
      else toast.success(message, { compactTitle: t("toastCloseAccount") });
      invalidateServerState(eligibilityKey);
      router.push("/users");
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotRemoveAccount")), t("toastCloseAccount"));
      setPending(false);
    }
  }

  const label = loading
    ? t("checkingRemovalEligibility")
    : eligibility?.action === "delete"
      ? t("deleteAccount")
      : eligibility?.action === "anonymize"
        ? t("anonymizeAccount")
        : t("removalUnavailableAction");

  return {
    canDelete,
    open,
    setOpen,
    pending,
    loading,
    eligibility,
    eligibilityError,
    label,
    remove,
  };
}

function RemovalAlerts({ removal }: { removal: AccountRemoval }) {
  const { t } = useLocale();
  if (!removal.canDelete) return null;
  return (
    <>
      {removal.eligibility?.requiresVenueExit && (
        <p role="alert" className="text-destructive max-w-md text-pretty text-sm">
          {t("accountAnonymizeExitRequired")}
        </p>
      )}
      {removal.eligibilityError && (
        <p role="alert" className="text-destructive max-w-md text-pretty text-sm">
          {removal.eligibilityError}
        </p>
      )}
    </>
  );
}

/**
 * `dialogOnly` (narrow headers) keeps just the confirmation: the trigger
 * lives in the "More actions" menu and the alerts under the header.
 */
function DeleteAccountButton({
  user,
  removal,
  dialogOnly = false,
}: {
  user: UserDetail;
  removal: AccountRemoval;
  dialogOnly?: boolean;
}) {
  const { t } = useLocale();
  const { canDelete, open, setOpen, pending, loading, eligibility, eligibilityError, remove } =
    removal;
  if (!canDelete) return null;

  return (
    <div className={dialogOnly ? "contents" : "space-y-2"}>
      {!dialogOnly && (
        <>
          <Button
            variant="outline"
            size="sm"
            className="text-destructive"
            disabled={loading || !eligibility}
            onClick={() => setOpen(true)}
          >
            {removal.label}
          </Button>
          {eligibility?.requiresVenueExit && (
            <p role="alert" className="text-destructive max-w-md text-pretty text-sm">
              {t("accountAnonymizeExitRequired")}
            </p>
          )}
          {eligibilityError && (
            <p role="alert" className="text-destructive max-w-md text-pretty text-sm">
              {eligibilityError}
            </p>
          )}
        </>
      )}
      {eligibility && (
        <AlertModal
          open={open}
          onOpenChange={setOpen}
          title={
            eligibility.action === "delete" ? t("deleteThisAccount") : t("anonymizeThisAccount")
          }
          description={
            eligibility.action === "delete"
              ? t("removeAccountDesc", { name: fullName(user), email: user.email })
              : t("accountAnonymizeDescription")
          }
          cancelLabel={t("cancel")}
          confirmLabel={eligibility.action === "delete" ? t("deleteAction") : t("anonymizeAction")}
          pending={pending}
          destructive
          reverseActions
          onConfirm={remove}
        >
          {eligibility.action === "anonymize" ? (
            <div className="text-muted-foreground space-y-2 text-pretty text-sm">
              <p>{t("accountAnonymizeConfirmBody")}</p>
              {eligibility.activeEventConsequences && (
                <p role="alert" className="text-destructive">
                  {t("accountAnonymizeActiveEvent")}
                </p>
              )}
              {eligibility.requiresVenueExit && (
                <p role="alert" className="text-destructive">
                  {t("accountAnonymizeExitRequired")}
                </p>
              )}
              <p>
                <Link href="/privacy" className="underline underline-offset-2">
                  {t("privacyPolicy")}
                </Link>
              </p>
            </div>
          ) : (
            <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-pretty text-sm">
              <li>{t("accountAccessRevokedConsequence")}</li>
              <li>
                {eligibility.operationalHistoryRetained
                  ? t("operationalHistoryRetainedConsequence")
                  : t("freshAccountRemovedConsequence")}
              </li>
              {eligibility.integrityWarning && <li>{t("accountRemovalIntegrityWarning")}</li>}
              <li>{t("cantBeUndone")}</li>
            </ul>
          )}
        </AlertModal>
      )}
    </div>
  );
}
