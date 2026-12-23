"use client";

// #935: tags belong to the company, never to a representative's profile.

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { ContactlessPaymentIcon } from "@phosphor-icons/react/dist/csr/ContactlessPayment";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { PlusIcon } from "@phosphor-icons/react/dist/csr/Plus";
import { QrCodeIcon } from "@phosphor-icons/react/dist/csr/QrCode";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { CopyValue } from "@/components/common/copy-value";
import { EmptyState } from "@/components/common/empty-state";
import { InlineTextForm } from "@/components/common/inline-text-form";
import { PageSection, RowList } from "@/components/common/page-section";
import { RowActions } from "@/components/common/row-actions";
import { SectionRecords } from "@/components/common/section-records";
import { Alert, AlertAction } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLiveReload } from "@/hooks/use-live-reload";
import { api, apiDownload } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { LABEL_MAX, STAND_TAG_COPY, type StandTag, standQrSvgPath } from "@/lib/stands";
import { toast } from "@/lib/toast";
import { LinkNfcDialog } from "../../company-tags/link-nfc-dialog";

export type { StandTag };

/** Must match the API's `companyTagUrl`. */
function companyTagLink(code: string): string {
  return `${window.location.origin}/s/${encodeURIComponent(code)}`;
}

const labelEditorId = (tag: StandTag) => `stand-tag-label-${tag.id}`;

export function StandTagsCard({
  enterpriseId,
  enterpriseName,
  scannable,
  onScannableChange,
}: {
  enterpriseId: number;
  enterpriseName: string;
  scannable: boolean;
  onScannableChange?: (scannable: boolean) => void;
}) {
  const { t, language } = useLocale();
  const [tags, setTags] = useState<StandTag[] | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [linking, setLinking] = useState<{ enterpriseId: number; name: string } | null>(null);
  const [busy, setBusy] = useState<"nfc" | "qr" | "scannable" | number | null>(null);
  const [removing, setRemoving] = useState<StandTag | null>(null);
  const [labelling, setLabelling] = useState<ReadonlySet<number>>(new Set());

  async function enableScanning() {
    setBusy("scannable");
    try {
      await api.put(`/api/enterprises/${enterpriseId}/stand-scannable`, { scannable: true });
      onScannableChange?.(true);
      toast.success(t("standScanningOn"), { compactTitle: t("standScannable") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("standCouldNotUpdateScannable")), t("standScannable"));
    } finally {
      setBusy(null);
    }
  }

  const load = useCallback(async () => {
    try {
      const data = await api.get<{ tags: StandTag[] }>(
        `/api/enterprises/${enterpriseId}/stand-tags`,
      );
      setTags(data.tags);
      setLoadError(null);
    } catch (err) {
      setLoadError(err);
    }
  }, [enterpriseId]);

  useEffect(() => {
    void load();
  }, [load]);

  useLiveReload(domainScope(SSE_TOPICS.SPONSORS), [EVENTS.DOMAIN_CHANGED], load);

  async function addQr() {
    setBusy("qr");
    try {
      const tag = await api.post<StandTag>(`/api/enterprises/${enterpriseId}/stand-tags`, {
        kind: "qr",
      });
      setTags((current) => [...(current ?? []), tag]);
      toast.success(t("standTagAdded"), { compactTitle: t("standTagGenerateQr") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("standTagCouldNotAdd")), t("standTagGenerateQr"));
    } finally {
      setBusy(null);
    }
  }

  async function download(tag: StandTag) {
    try {
      // The API renders the SVG so it matches the staff zip export.
      await apiDownload(standQrSvgPath(enterpriseId, tag.id), `${tag.code}.svg`);
    } catch (err) {
      toast.error(apiErrorText(err, t, t("standQrCouldNotDownload")), t("standDownloadQrSvg"));
    }
  }

  async function saveLabel(tag: StandTag, label: string | null) {
    if (label === (tag.label ?? null)) return true;
    try {
      const saved = await api.patch<StandTag>(
        `/api/enterprises/${enterpriseId}/stand-tags/${tag.id}`,
        { label },
      );
      setTags((current) => (current ?? []).map((item) => (item.id === saved.id ? saved : item)));
      toast.success(t("standTagLabelSaved"), { compactTitle: t("standTagEditLabel") });
      return true;
    } catch (err) {
      toast.error(apiErrorText(err, t, t("standTagCouldNotSaveLabel")), t("standTagEditLabel"));
      return false;
    }
  }

  async function confirmRemove() {
    if (!removing) return;
    const tag = removing;
    setBusy(tag.id);
    try {
      await api.delete(`/api/enterprises/${enterpriseId}/stand-tags/${tag.id}`);
      setTags((current) => (current ?? []).filter((item) => item.id !== tag.id));
      setRemoving(null);
      toast.success(t("standTagRemoved"), { compactTitle: t("standTagRemove") });
    } catch (err) {
      toast.error(apiErrorText(err, t, t("standTagCouldNotRemove")), t("standTagRemove"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <PageSection
      prominent
      title={t("standTags")}
      anchor="enterprise-tags"
      action={
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              disabled={busy !== null}
              loading={busy === "qr"}
            >
              <PlusIcon aria-hidden="true" />
              {t("standTagAdd")}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => void addQr()}>
              <QrCodeIcon aria-hidden="true" />
              {t("standTagGenerateQr")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setLinking({ enterpriseId, name: enterpriseName })}>
              <ContactlessPaymentIcon aria-hidden="true" />
              {t("standTagLinkNfc")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      }
    >
      <SectionRecords
        query={{ data: tags, error: loadError, refetch: load }}
        failure={t("standTagsCouldNotLoad")}
        empty={<EmptyState inline art="scanNfc" title={t("standTagsEmpty")} />}
      >
        {(rows) => (
          <RowList>
            {rows.map((tag) => (
              <div key={tag.id} className="list-row flex min-w-0 items-center gap-3 py-3">
                {tag.kind === "qr" ? (
                  <div className="shrink-0 rounded-control border bg-print p-1">
                    <QRCodeSVG
                      value={companyTagLink(tag.code)}
                      title={`${enterpriseName} QR`}
                      level="Q"
                      marginSize={1}
                      bgColor="var(--print)"
                      fgColor="var(--print-dark)"
                      size={56}
                    />
                  </div>
                ) : (
                  <ContactlessPaymentIcon
                    className="text-muted-foreground mx-5 size-6 shrink-0"
                    aria-label={t("standTagNfc")}
                  />
                )}
                <div className="min-w-0 flex-1">
                  {labelling.has(tag.id) ? (
                    <InlineTextForm
                      id={labelEditorId(tag)}
                      label={t("standTagLabel")}
                      value={tag.label ?? null}
                      maxLength={LABEL_MAX}
                      placeholder={t("standTagNamePlaceholder")}
                      className="-mx-1.5"
                      onSave={(label) => saveLabel(tag, label)}
                      onClose={() =>
                        setLabelling(
                          (current) => new Set([...current].filter((id) => id !== tag.id)),
                        )
                      }
                    />
                  ) : (
                    tag.label && <p className="truncate type-label">{tag.label}</p>
                  )}
                  <CopyValue
                    value={tag.code}
                    label={t("standTagCopyCodeOf", { code: tag.label ?? tag.code })}
                    messages={STAND_TAG_COPY}
                    className="text-sm"
                  />
                  <p className="type-meta">{formatEventDate(tag.createdAt, language, "date")}</p>
                </div>
                <RowActions
                  menuLabel={t("rowActionsAria", { name: tag.label ?? tag.code })}
                  actions={[
                    ...(tag.kind === "qr"
                      ? [
                          {
                            id: "download",
                            label: `${t("standDownloadQrSvg")}: ${tag.label ?? tag.code}`,
                            icon: <DownloadSimpleIcon aria-hidden="true" />,
                            onSelect: () => void download(tag),
                          },
                        ]
                      : []),
                    {
                      id: "label",
                      label: t("standTagEditLabel"),
                      icon: <PencilSimpleIcon aria-hidden="true" />,
                      disabled: busy !== null,
                      editorId: labelEditorId(tag),
                      onSelect: () => setLabelling((current) => new Set(current).add(tag.id)),
                    },
                    {
                      id: "remove",
                      label: t("standTagRemove"),
                      icon: <TrashIcon aria-hidden="true" />,
                      destructive: true,
                      disabled: busy !== null,
                      onSelect: () => setRemoving(tag),
                    },
                  ]}
                />
              </div>
            ))}
          </RowList>
        )}
      </SectionRecords>
      {!scannable && (
        <Alert
          variant="warning"
          role="status"
          action={
            <AlertAction
              disabled={busy !== null}
              loading={busy === "scannable"}
              onClick={() => void enableScanning()}
            >
              {t("standTurnOnScanning")}
            </AlertAction>
          }
        >
          {t("standNotScannableNotice")}
        </Alert>
      )}
      <LinkNfcDialog
        stand={linking}
        onOpenChange={(open) => {
          if (!open) setLinking(null);
        }}
        onLinked={(_, tag) => {
          setTags((current) => [...(current ?? []), tag]);
          setLinking(null);
        }}
      />
      <AlertModal
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={t("standTagRemoveQuestion", { name: removing?.label ?? removing?.code ?? "" })}
        description={t(removing?.kind === "qr" ? "standTagRemoveQrDesc" : "standTagRemoveNfcDesc")}
        cancelLabel={t("cancel")}
        confirmLabel={t("standTagRemove")}
        destructive
        pending={removing !== null && busy === removing.id}
        onConfirm={confirmRemove}
      />
    </PageSection>
  );
}
