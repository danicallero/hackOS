"use client";

import type { Icon as PhosphorIcon } from "@phosphor-icons/react";
import { IdentificationCardIcon } from "@phosphor-icons/react/dist/csr/IdentificationCard";
import { TicketIcon } from "@phosphor-icons/react/dist/csr/Ticket";
import { EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { QrCode, SkeletonQrCode } from "@/components/common/qr-code";
import { SkeletonRegion } from "@/components/common/skeletons";
import { WalletButtons, type WalletPurpose } from "@/components/common/wallet-buttons";
import { Skeleton } from "@/components/ui/skeleton";
import { useServerResource } from "@/hooks/use-server-resource";
import { useLocale } from "@/lib/i18n";
import { logisticsApi } from "@/lib/logistics";

/** H28 */
export function WalletSection() {
  const { t } = useLocale();
  const ticket = useServerResource(["me-ticket"], () => logisticsApi.myTicket());

  if (ticket.error && !ticket.data) {
    return (
      <LoadFailure title={t("couldNotLoadQrCodes")} error={ticket.error} onRetry={ticket.reload} />
    );
  }
  if (!ticket.data) {
    return (
      <SkeletonRegion className="@container">
        <div className="grid gap-(--space-within-section) @xl:grid-cols-2">
          <SkeletonPass />
          <SkeletonPass />
        </div>
      </SkeletonRegion>
    );
  }
  return (
    <div className="@container">
      <div className="grid gap-(--space-within-section) @xl:grid-cols-2">
        <Pass purpose="ticket" icon={TicketIcon} value={ticket.data.ticketToken} />
        <Pass purpose="badge" icon={IdentificationCardIcon} value={ticket.data.badgeId} />
      </div>
    </div>
  );
}

function SkeletonPass() {
  return (
    <div className="rounded-surface border bg-card flex min-w-0 flex-col gap-4 p-4 sm:p-5">
      <div className="type-subheading">
        <Skeleton className="h-[1lh] w-32" />
      </div>
      <div className="flex justify-center">
        <SkeletonQrCode />
      </div>
    </div>
  );
}

function Pass({
  purpose,
  icon: Icon,
  value,
}: {
  purpose: WalletPurpose;
  icon: PhosphorIcon;
  value: string | null;
}) {
  const { t } = useLocale();
  const title = purpose === "ticket" ? t("entranceTicket") : t("badge");
  return (
    <section
      aria-label={title}
      className="rounded-surface border bg-card flex min-w-0 flex-col gap-4 p-4 sm:p-5"
    >
      <h3 className="type-subheading flex items-center gap-2">
        <Icon aria-hidden="true" className="text-muted-foreground size-5 shrink-0" />
        {title}
      </h3>
      {value ? (
        <>
          <QrCode
            value={value}
            label={title}
            variant="plain"
            showLabel={false}
            className="text-center"
          />
          <WalletButtons purpose={purpose} className="justify-center" />
        </>
      ) : (
        <EmptyState
          inline
          art={purpose === "ticket" ? "ticket" : "scanNfc"}
          className="flex-1"
          title={purpose === "ticket" ? t("ticketNotReadyTitle") : t("badgeNotReadyTitle")}
          description={purpose === "ticket" ? t("noTicketYet") : t("noBadgeYet")}
        />
      )}
    </section>
  );
}
