"use client";

import { CAPABILITIES } from "@hackos/shared/capabilities";
import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
import { useCallback, useEffect, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { LoadFailure } from "@/components/common/load-failure";
import { MoreMenu } from "@/components/common/more-menu";
import { PageRow, PageSection, RowList } from "@/components/common/page-section";
import { SkeletonRegion, SkeletonRows } from "@/components/common/skeletons";
import { StatusBadge } from "@/components/common/status-badge";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { FieldError } from "@/components/ui/field-error";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { apiErrorText } from "@/lib/api-error-text";
import {
  type Certificate,
  type CertificateOverview,
  type CertificateType,
  certificatesApi,
  certificateTypesApi,
  groupCertificatesByEdition,
} from "@/lib/certificates";
import { eventDateFormat } from "@/lib/datetime";
import { LANGS, languageName, type MessageKey, useLocale } from "@/lib/i18n";
import { useCan } from "@/lib/session";
import { toast } from "@/lib/toast";
import type { Language } from "@/lib/types";
import { useOverlayPresence } from "@/lib/use-overlay-presence";
import { HoursInput } from "./hours-input";
import { IssueCertificatePanel } from "./issue-certificate-panel";
import { RevokeCertificateDialog } from "./revoke-certificate-dialog";

/** #1083: download issues the document the first time and then always returns that stored copy. */
export function CertificatesPanel({
  staffUserId,
  namedBy,
  onChanged,
}: {
  staffUserId?: number;
  namedBy?: React.ComponentProps<typeof PageSection>["namedBy"];
  onChanged?: () => void;
}) {
  const { t, language } = useLocale();
  const staff = staffUserId !== undefined;
  const canExport = useCan(CAPABILITIES.LOGISTICS_STATS);
  const [data, setData] = useState<CertificateOverview | null>(null);
  const [error, setError] = useState<unknown>(null);
  // Follows the interface language until the person picks one, since the
  // language can resolve after this panel mounts.
  const [picked, setLocale] = useState<Language | null>(null);
  const locale = picked ?? language;
  const [certifiedHours, setCertifiedHours] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [approving, setApproving] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<Certificate | null>(null);
  const { open: revokeOpen, key: revokeKey } = useOverlayPresence(revoking);

  const load = useCallback(async () => {
    try {
      setData(staff ? await certificatesApi.ofUser(staffUserId) : await certificatesApi.mine());
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [staff, staffUserId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(key: string, action: () => Promise<unknown>, done?: string) {
    setPending(key);
    try {
      await action();
      if (done) toast.success(done, { compactTitle: t("toastCertificate") });
      await load();
      onChanged?.();
      return true;
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotUseCertificate")), t("toastCertificate"));
      return false;
    } finally {
      setPending(null);
    }
  }

  if (error)
    return (
      <LoadFailure title={t("couldNotLoadCertificates")} error={error} onRetry={() => load()} />
    );
  if (!data) {
    return (
      <SkeletonRegion>
        <SkeletonRows rows={3} meta trailing />
      </SkeletonRegion>
    );
  }

  const download = (id: number) =>
    staff ? certificatesApi.download(id) : certificatesApi.downloadMine(id);
  const issue = (type: CertificateType, refresh = false) =>
    staff
      ? certificateTypesApi.issue({ typeId: type.id, userId: staffUserId, locale, refresh })
      : certificateTypesApi.issueMine(type.id, locale, refresh);
  const rows = (data.types ?? []).filter((type) => !type.requiresActivity);
  const live = (type: CertificateType) =>
    data.certificates.find(
      (cert) =>
        cert.typeId === type.id &&
        cert.locale === locale &&
        !cert.revokedAt &&
        !cert.supersededAt &&
        !cert.activityName,
    );
  const shown = new Set(rows.flatMap((type) => live(type)?.id ?? []));
  const others = data.certificates.filter((cert) => !shown.has(cert.id));
  const eligibility = data.eligibility;
  const awardInput =
    certifiedHours ?? (data.settings?.awardHours == null ? "" : String(data.settings.awardHours));
  const awardHours = Number(awardInput);
  const hoursWrong = approving && !(awardHours > 0 && awardHours <= 999);
  const reasonMissing = approving && !reason.trim();
  const dateFormat = eventDateFormat(language, "date");
  const editionGroups = staff ? null : groupCertificatesByEdition(data.certificates);

  const rowMenu = (cert: Certificate) => (
    <MoreMenu
      variant="ghost"
      size="icon-xs"
      label={t("rowActionsAria", { name: cert.typeName ?? t("certificates") })}
    >
      <DropdownMenuItem asChild>
        <a href={`/verify/${encodeURIComponent(cert.code)}`} target="_blank" rel="noreferrer">
          {t("certificateVerifyTitle")}
          <ArrowSquareOutIcon aria-hidden="true" />
          <span className="sr-only"> {t("opensInNewTab")}</span>
        </a>
      </DropdownMenuItem>
      <DropdownMenuItem variant="destructive" onSelect={() => setRevoking(cert)}>
        <ProhibitIcon aria-hidden="true" />
        {t("certificateRevokeTitle")}
      </DropdownMenuItem>
    </MoreMenu>
  );

  const body = (
    <div className="space-y-(--space-within-section)">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={locale} onValueChange={(v) => setLocale(v as Language)}>
          <SelectTrigger aria-label={t("language")} className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LANGS.map((item) => (
              <SelectItem key={item} value={item}>
                {languageName(item)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {staff && (
          <div className="flex flex-wrap gap-2 sm:ml-auto">
            {canExport && (
              <Button
                variant="outline"
                disabled={pending !== null}
                onClick={() =>
                  void run("evidence", () => certificatesApi.downloadEvidence(staffUserId))
                }
              >
                <DownloadSimpleIcon aria-hidden="true" />
                {t("certificatePersonEvidenceCsv")}
              </Button>
            )}
            <IssueCertificatePanel userId={staffUserId} onIssued={() => void load()} />
          </div>
        )}
      </div>

      {editionGroups ? (
        editionGroups.map((group) => (
          <section key={group.key} className="space-y-1">
            <h3 className="type-subheading text-muted-foreground">{group.name}</h3>
            <RowList>
              {group.certificates.map((cert) => (
                <PageRow
                  key={cert.id}
                  href={null}
                  title={cert.typeName ?? t("certificates")}
                  subtitle={[cert.activityName, dateFormat.format(new Date(cert.issuedAt))]
                    .filter(Boolean)
                    .join(", ")}
                  actions={
                    <Button
                      variant="outline"
                      size="xs"
                      loading={pending === `cert-${cert.id}`}
                      disabled={pending !== null}
                      onClick={() => void run(`cert-${cert.id}`, () => download(cert.id))}
                    >
                      <DownloadSimpleIcon aria-hidden="true" />
                      {t("certificateDownload")}
                      <span className="sr-only"> {cert.typeName ?? t("certificates")}</span>
                    </Button>
                  }
                />
              ))}
            </RowList>
          </section>
        ))
      ) : rows.length === 0 ? (
        <EmptyState inline art="diploma" title={t("certificatesNone")} />
      ) : (
        <RowList>
          {rows.map((type) => {
            const cert = live(type);
            const blocked = !cert && Boolean(type.availability);
            return (
              <PageRow
                key={type.id}
                href={null}
                title={type.name[language]}
                subtitle={
                  cert
                    ? `${dateFormat.format(new Date(cert.issuedAt))}${cert.outdated ? `, ${t("certificateOutdated")}` : ""}`
                    : blocked
                      ? t(`apiError_certificate_${type.availability}` as MessageKey)
                      : null
                }
                actions={
                  <>
                    {cert?.outdated && (
                      <Button
                        variant="outline"
                        size="xs"
                        loading={pending === `update-${type.id}`}
                        disabled={pending !== null}
                        onClick={() =>
                          void run(`update-${type.id}`, async () => {
                            await download((await issue(type, true)).id);
                          })
                        }
                      >
                        {t("certificateUpdate")}
                        <span className="sr-only"> {type.name[language]}</span>
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="xs"
                      loading={pending === `type-${type.id}`}
                      disabled={pending !== null || blocked}
                      onClick={() =>
                        void run(`type-${type.id}`, async () => {
                          await download((cert ?? (await issue(type))).id);
                        })
                      }
                    >
                      <DownloadSimpleIcon aria-hidden="true" />
                      {t("certificateDownload")}
                      <span className="sr-only"> {type.name[language]}</span>
                    </Button>
                    {staff && cert ? rowMenu(cert) : null}
                  </>
                }
              />
            );
          })}
        </RowList>
      )}

      {staff && others.length > 0 && (
        <section className="space-y-1">
          <h3 className="type-subheading text-muted-foreground">
            {t("certificateOtherDocuments")}
          </h3>
          <ul className="divide-border divide-y sm:grid sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-x-3">
            {others.map((cert) => (
              <li
                key={cert.id}
                className="flex flex-wrap items-center gap-3 py-3 sm:col-span-full sm:grid sm:grid-cols-subgrid"
              >
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2">
                  <span className="type-row-title">{cert.typeName}</span>
                  <span className="text-muted-foreground text-sm">
                    {[
                      cert.activityName,
                      cert.locale.toUpperCase(),
                      dateFormat.format(new Date(cert.issuedAt)),
                    ]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </div>
                {cert.revokedAt ? (
                  <StatusBadge tone="danger">{t("certificateRevoked")}</StatusBadge>
                ) : cert.supersededAt ? (
                  <StatusBadge>{t("certificateSuperseded")}</StatusBadge>
                ) : null}
                {cert.revokedAt ? null : (
                  <div className="flex shrink-0 items-center gap-1 sm:col-start-3">
                    <Button
                      variant="outline"
                      size="xs"
                      loading={pending === `cert-${cert.id}`}
                      disabled={pending !== null}
                      onClick={() => void run(`cert-${cert.id}`, () => download(cert.id))}
                    >
                      <DownloadSimpleIcon aria-hidden="true" />
                      {t("certificateDownload")}
                      <span className="sr-only"> {cert.typeName}</span>
                    </Button>
                    {rowMenu(cert)}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {staff && (
        <section className="space-y-4 border-t pt-5">
          <div className="space-y-1">
            <h3 className="type-subheading">{t("certificateCertifiedHours")}</h3>
            <p className="text-muted-foreground text-sm tabular-nums">
              {t("certificateHoursSoFar", { hours: String(eligibility.hours) })}
              {eligibility.certifiedHours != null &&
                `, ${t("certificateAwardedHours", { hours: String(eligibility.certifiedHours) })}`}
            </p>
            {eligibility.approval && (
              <p className="text-muted-foreground text-sm">
                {t("certificateOverrideReason")}: {eligibility.approval.reason}
              </p>
            )}
          </div>
          <p className="text-muted-foreground text-sm">{t("certificateAwardHelp")}</p>
          <div className="@container">
            <div className="grid items-start gap-4 @lg:grid-cols-[10rem_minmax(0,1fr)_auto]">
              <div className="space-y-2">
                <Label htmlFor="certificate-award-hours" required>
                  {t("columnHours")}
                </Label>
                <HoursInput
                  id="certificate-award-hours"
                  aria-required
                  value={awardInput}
                  onChange={(e) => setCertifiedHours(e.target.value)}
                  disabled={pending !== null}
                  aria-invalid={hoursWrong || undefined}
                  aria-describedby={hoursWrong ? "certificate-award-hours-error" : undefined}
                />
                {hoursWrong && (
                  <FieldError id="certificate-award-hours-error">
                    {t("certificateHoursRange")}
                  </FieldError>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="certificate-override" required>
                  {t("certificateOverrideReason")}
                </Label>
                <Input
                  id="certificate-override"
                  aria-required
                  value={reason}
                  maxLength={2000}
                  onChange={(e) => setReason(e.target.value)}
                  disabled={pending !== null}
                  aria-invalid={reasonMissing || undefined}
                  aria-describedby={reasonMissing ? "certificate-override-error" : undefined}
                />
                {reasonMissing && (
                  <FieldError id="certificate-override-error">{t("fieldRequired")}</FieldError>
                )}
              </div>
              <div className="@lg:pt-7">
                <SubmitButton
                  variant="outline"
                  pending={pending === "approve"}
                  disabled={pending !== null}
                  onClick={() => {
                    setApproving(true);
                    if (!(awardHours > 0 && awardHours <= 999) || !reason.trim()) return;
                    void run(
                      "approve",
                      () => certificatesApi.approve(staffUserId, awardHours, reason.trim()),
                      t("certificateApprovedToast"),
                    );
                  }}
                >
                  {t("certificateApproveHours")}
                </SubmitButton>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );

  return (
    <>
      {staff ? (
        <PageSection prominent title={t("certificates")} namedBy={namedBy}>
          {body}
        </PageSection>
      ) : (
        body
      )}
      {staff ? (
        <RevokeCertificateDialog
          key={revokeKey}
          open={revokeOpen}
          pending={pending !== null}
          onClose={() => setRevoking(null)}
          onRevoke={async (reason) => {
            if (!revoking) return;
            const revoked = await run(
              "revoke",
              () => certificatesApi.revoke(revoking.id, reason),
              t("certificateRevokedToast"),
            );
            if (revoked) setRevoking(null);
          }}
        />
      ) : null}
    </>
  );
}
