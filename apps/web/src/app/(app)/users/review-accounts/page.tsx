"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ArrowsClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowsClockwise";
import { useState } from "react";
import { AccessDenied } from "@/components/common/access-denied";
import { AlertModal } from "@/components/common/alert-modal";
import { BackLink } from "@/components/common/back-link";
import { type Column, DataTable, ROW_META } from "@/components/common/data-table";
import { MobileRow } from "@/components/common/mobile-row";
import { PageHeader } from "@/components/common/page-header";
import { PageLayout } from "@/components/common/page-layout";
import { KeyFacts } from "@/components/common/record-layout";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { HoverHint } from "@/components/ui/tooltip";
import { useServerResource } from "@/hooks/use-server-resource";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { type Translate, useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";

type FixtureAccount = {
  fixtureKey: string;
  kind: "participant" | "staff";
  email: string;
};

type RegenerateResponse = {
  generation: number;
  accounts: FixtureAccount[];
  staticDeletionPinConfigured: true;
};

type FixtureStatusAccount = Omit<FixtureAccount, "email"> & {
  email: string | null;
  active: boolean;
  lastAuthenticatedAt: string | null;
  lastAuthenticatedIp: string | null;
};

type FixtureStatusResponse = {
  generation: number;
  accounts: FixtureStatusAccount[];
};

function fixtureKindLabel(kind: FixtureAccount["kind"], t: Translate): string {
  return kind === "staff" ? t("staff") : t("participant");
}

/** Synthetic accounts for App Store review (docs/features/reviewer-fixtures.md). */
export default function ReviewAccountsPage() {
  const { t } = useLocale();
  const allowed = useCan(CAPABILITIES.ADMIN_ALL);
  if (!allowed) return <AccessDenied ask={t("reviewFixturesDeniedDesc")} />;
  return <ReviewAccounts />;
}

function ReviewAccounts() {
  const { t, language } = useLocale();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const status = useServerResource(["review-fixtures"], (signal) =>
    api.get<FixtureStatusResponse>("/api/admin/review-fixtures", { signal }),
  );

  async function regenerate() {
    setPending(true);
    try {
      const response = await api.post<RegenerateResponse>(
        "/api/admin/review-fixtures/regenerate",
        {},
      );
      status.mutate({
        generation: response.generation,
        accounts: response.accounts.map((account) => ({
          ...account,
          active: true,
          lastAuthenticatedAt: null,
          lastAuthenticatedIp: null,
        })),
      });
      setConfirmOpen(false);
      toast.success(t("reviewFixturesRegenerated"), {
        compactTitle: t("toastReviewAccounts"),
        description: t("reviewFixturesCredentialsHint"),
      });
    } catch (error) {
      toast.error(
        apiErrorText(error, t, t("reviewFixturesRegenerateFailed")),
        t("toastReviewAccounts"),
      );
    } finally {
      setPending(false);
    }
  }

  const available = (account: FixtureStatusAccount) => account.active && account.email !== null;
  const availability = (account: FixtureStatusAccount) =>
    available(account) ? (
      <span className="text-sm">{t("reviewFixturesAvailable")}</span>
    ) : (
      <StatusBadge>{t("reviewFixturesUnavailable")}</StatusBadge>
    );
  const lastSignIn = (account: FixtureStatusAccount) =>
    account.lastAuthenticatedAt
      ? formatEventDate(account.lastAuthenticatedAt, language, "dateTime")
      : t("reviewFixturesNeverUsed");
  const columns: Column<FixtureStatusAccount>[] = [
    {
      id: "account",
      header: t("reviewFixturesScenario"),
      cell: (account) => (
        <div className="min-w-0">
          <span className="block truncate type-row-title">{account.fixtureKey}</span>
          <span {...ROW_META}>{fixtureKindLabel(account.kind, t)}</span>
        </div>
      ),
    },
    {
      id: "email",
      header: t("reviewFixturesAddress"),
      className: "font-mono text-xs",
      cell: (account) =>
        account.email && (
          <HoverHint text={account.email} whenCut>
            <span className="block truncate">{account.email}</span>
          </HoverHint>
        ),
    },
    { id: "status", header: t("statusColumn"), width: "w-36", cell: availability },
    {
      id: "last-sign-in",
      header: t("reviewFixturesLastSignIn"),
      className: "tabular-nums",
      cell: lastSignIn,
    },
    {
      id: "ip",
      header: t("reviewFixturesIpOrigin"),
      className: "font-mono text-xs",
      cell: (account) => account.lastAuthenticatedIp && <bdi>{account.lastAuthenticatedIp}</bdi>,
    },
  ];

  return (
    <PageLayout width="workspace">
      <div className="flex flex-col gap-(--space-within-section)">
        <PageHeader
          title={t("reviewFixturesTitle")}
          context={<BackLink href="/users" label={t("users")} />}
          meta={
            status.data && status.data.generation > 0 ? (
              <KeyFacts>
                <span key="generation" className="tabular-nums">
                  {t("reviewFixturesGeneration", { generation: status.data.generation })}
                </span>
              </KeyFacts>
            ) : undefined
          }
          primaryAction={
            <AlertModal
              open={confirmOpen}
              onOpenChange={setConfirmOpen}
              trigger={
                <Button disabled={pending}>
                  <ArrowsClockwiseIcon aria-hidden="true" />
                  {t("reviewFixturesRegenerate")}
                </Button>
              }
              title={t("reviewFixturesConfirmTitle")}
              description={t("reviewFixturesConfirmDescription")}
              cancelLabel={t("cancel")}
              confirmLabel={t("reviewFixturesRegenerate")}
              pending={pending}
              destructive
              onConfirm={() => void regenerate()}
            />
          }
        />
        <DataTable
          label={t("reviewFixturesTitle")}
          columns={columns}
          data={status.data?.accounts ?? []}
          getRowId={(account) => account.fixtureKey}
          loading={status.loading}
          error={
            status.error
              ? {
                  title: t("couldNotLoadReviewFixtures"),
                  cause: status.error,
                  onRetry: status.reload,
                }
              : undefined
          }
          empty={{ title: t("noReviewAccountsTitle"), art: "contacts" }}
          renderMobileRow={(account) => (
            <MobileRow title={account.fixtureKey} name={account.fixtureKey}>
              <span>{fixtureKindLabel(account.kind, t)}</span>
              {availability(account)}
              {account.email && <span className="font-mono break-all">{account.email}</span>}
              <span className="tabular-nums">
                {t("reviewFixturesLastSignIn")}: {lastSignIn(account)}
              </span>
              {account.lastAuthenticatedIp && (
                <bdi className="font-mono">{account.lastAuthenticatedIp}</bdi>
              )}
            </MobileRow>
          )}
        />
      </div>
    </PageLayout>
  );
}
