"use client";

import { ArrowSquareOutIcon } from "@phosphor-icons/react/dist/csr/ArrowSquareOut";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { ProhibitIcon } from "@phosphor-icons/react/dist/csr/Prohibit";
import { useState } from "react";
import { type Column, DataTable } from "@/components/common/data-table";
import { Modal } from "@/components/common/modal";
import { SectionCard } from "@/components/common/section-card";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useServerResource } from "@/hooks/use-server-resource";
import { apiErrorText } from "@/lib/api-error-text";
import { type Certificate, certificatesApi, certificateTypesApi } from "@/lib/certificates";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { IssueCertificateDialog } from "./issue-certificate-dialog";

/** #1083: named guest documents remain manageable after the issuance dialog closes. */
export function IssuedCertificates() {
  const { t, language } = useLocale();
  const issued = useServerResource(["issued-certificates"], certificateTypesApi.issued);
  const [status, setStatus] = useState("all");
  const [scope, setScope] = useState("all");
  const [pending, setPending] = useState(false);
  const [revoking, setRevoking] = useState<Certificate | null>(null);
  const [reason, setReason] = useState("");
  async function run(action: () => Promise<unknown>) {
    setPending(true);
    try {
      await action();
      issued.reload();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotUseCertificate")), t("toastCertificate"));
    } finally {
      setPending(false);
    }
  }
  const columns: Column<Certificate>[] = [
    {
      id: "recipient",
      header: t("certificateRecipientName"),
      cell: (c) => c.recipientName,
      sortValue: (c) => c.recipientName,
    },
    {
      id: "type",
      header: t("certificateType"),
      cell: (c) => (
        <div>
          <p>{c.typeName}</p>
          {c.activityName && <p className="text-muted-foreground text-sm">{c.activityName}</p>}
        </div>
      ),
    },
    {
      id: "code",
      header: t("certificateCodeLabel"),
      cell: (c) => <span className="font-mono text-xs">{c.code}</span>,
    },
    {
      id: "issued",
      header: t("certificateIssuedDate"),
      cell: (c) => formatEventDate(c.issuedAt, language, "date"),
      sortValue: (c) => c.issuedAt,
    },
    {
      id: "status",
      header: t("statusColumn"),
      cell: (c) => t(c.revokedAt ? "certificateRevoked" : "certificateValid"),
    },
  ];
  const data = (issued.data?.items ?? []).filter(
    (c) =>
      (scope !== "guests" || c.userId == null) &&
      (status === "all" || (status === "valid" ? !c.revokedAt : !!c.revokedAt)),
  );
  return (
    <SectionCard
      variant="plain"
      title={t("certificateIssuedRegister")}
      action={<IssueCertificateDialog onIssued={issued.reload} />}
    >
      <div className="flex flex-wrap gap-3">
        <Select value={scope} onValueChange={setScope}>
          <SelectTrigger aria-label={t("certificateRecipients")} className="w-full sm:w-60">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="guests">{t("certificateGuestRecipients")}</SelectItem>
            <SelectItem value="all">{t("certificateAllRecipients")}</SelectItem>
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger aria-label={t("statusColumn")} className="w-full sm:w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("certificateAllStatuses")}</SelectItem>
            <SelectItem value="valid">{t("certificateValid")}</SelectItem>
            <SelectItem value="revoked">{t("certificateRevoked")}</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <DataTable
        columns={columns}
        data={data}
        getRowId={(c) => String(c.id)}
        searchable={(c) => `${c.recipientName} ${c.typeName} ${c.activityName} ${c.code}`}
        loading={issued.loading}
        pageSize={15}
        error={
          issued.error
            ? {
                message: apiErrorText(issued.error, t, t("couldNotLoadCertificates")),
                onRetry: issued.reload,
              }
            : undefined
        }
        rowActions={(c) =>
          c.revokedAt
            ? []
            : [
                {
                  id: "download",
                  label: t("certificateDownload"),
                  icon: <DownloadSimpleIcon aria-hidden="true" />,
                  onSelect: () => void run(() => certificatesApi.download(c.id)),
                  disabled: pending,
                },
                {
                  id: "verify",
                  label: t("certificateVerifyTitle"),
                  icon: <ArrowSquareOutIcon aria-hidden="true" />,
                  href: `/verify/${encodeURIComponent(c.code)}`,
                },
                {
                  id: "revoke",
                  label: t("certificateRevoke"),
                  icon: <ProhibitIcon aria-hidden="true" />,
                  onSelect: () => {
                    setReason("");
                    setRevoking(c);
                  },
                  destructive: true,
                },
              ]
        }
      />
      <Modal
        open={revoking !== null}
        onOpenChange={(open) => !open && setRevoking(null)}
        title={t("certificateRevokeTitle")}
        footer={
          <>
            <Button variant="outline" disabled={pending} onClick={() => setRevoking(null)}>
              {t("cancel")}
            </Button>
            <SubmitButton
              pending={pending}
              disabled={!reason.trim()}
              onClick={() => {
                const target = revoking;
                if (!target) return;
                void run(async () => {
                  await certificatesApi.revoke(target.id, reason.trim());
                  setRevoking(null);
                });
              }}
            >
              {t("certificateRevoke")}
            </SubmitButton>
          </>
        }
      >
        <Label htmlFor="issued-revoke-reason">{t("reasonLabel")}</Label>
        <Input
          id="issued-revoke-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          disabled={pending}
        />
      </Modal>
    </SectionCard>
  );
}
