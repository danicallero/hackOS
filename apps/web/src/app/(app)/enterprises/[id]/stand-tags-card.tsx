"use client";

// Company tags (#935): NFC tags or wristbands (by serial number) and printable
// QR codes that attendees scan to collect this company in their event diary.
// Staff only (sponsors:manage). Tags belong to the company, never to a rep's
// profile.

import { domainScope, EVENTS, SSE_TOPICS } from "@hackos/shared/events";
import { ContactlessPaymentIcon } from "@phosphor-icons/react/dist/csr/ContactlessPayment";
import { CopyIcon } from "@phosphor-icons/react/dist/csr/Copy";
import { DownloadSimpleIcon } from "@phosphor-icons/react/dist/csr/DownloadSimple";
import { PencilSimpleIcon } from "@phosphor-icons/react/dist/csr/PencilSimple";
import { QrCodeIcon } from "@phosphor-icons/react/dist/csr/QrCode";
import { TrashIcon } from "@phosphor-icons/react/dist/csr/Trash";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useId, useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { EmptyState } from "@/components/common/empty-state";
import { IconButton } from "@/components/common/icon-button";
import { Modal } from "@/components/common/modal";
import { PageSection, RowList } from "@/components/common/page-section";
import { RowActions } from "@/components/common/row-actions";
import { SectionRecords } from "@/components/common/section-records";
import { SubmitButton } from "@/components/common/submit-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { useLiveReload } from "@/hooks/use-live-reload";
import {
  confirmDiscardUnsavedChanges,
  useUnsavedChangesGuard,
} from "@/hooks/use-unsaved-changes-guard";
import { api, apiDownload } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { LABEL_MAX, type StandTag, standQrSvgPath } from "@/lib/stands";
import { toast } from "@/lib/toast";
import { LinkNfcDialog } from "../../company-tags/link-nfc-dialog";

export type { StandTag };

/** The tag link the printed QR holds (the API's `companyTagUrl` on this web host). */
function companyTagLink(code: string): string {
  return `${window.location.origin}/s/${encodeURIComponent(code)}`;
}

function TagLabelDialog({
  enterpriseId,
  tag,
  onOpenChange,
  onSaved,
}: {
  enterpriseId: number;
  tag: StandTag | null;
  onOpenChange: (open: boolean) => void;
  onSaved: (tag: StandTag) => void;
}) {
  const { t } = useLocale();
  const inputId = useId();
  const [value, setValue] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (tag) setValue(tag.label ?? "");
  }, [tag]);
  const dirty = tag !== null && value !== (tag.label ?? "");
  useUnsavedChangesGuard(dirty);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!tag) return;
    setPending(true);
    try {
      const saved = await api.patch<StandTag>(
        `/api/enterprises/${enterpriseId}/stand-tags/${tag.id}`,
        { label: value.trim() || null },
      );
      toast.success(t("standTagLabelSaved"), { compactTitle: t("standTagEditLabel") });
      onSaved(saved);
    } catch (err) {
      toast.error(apiErrorText(err, t, t("standTagCouldNotSaveLabel")), t("standTagEditLabel"));
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      open={tag !== null}
      onOpenChange={async (open) => {
        if (pending || (!open && !(await confirmDiscardUnsavedChanges(dirty)))) return;
        onOpenChange(open);
      }}
      title={t("standTagEditLabel")}
      size="sm"
      footer={
        <SubmitButton form="tag-label-form" pending={pending}>
          {t("save")}
        </SubmitButton>
      }
    >
      <form id="tag-label-form" onSubmit={submit} noValidate className="space-y-2 pb-1">
        <Label htmlFor={inputId}>{t("standTagLabel")}</Label>
        <Input
          id={inputId}
          value={value}
          maxLength={LABEL_MAX}
          autoComplete="off"
          autoFocus
          placeholder={t("standTagNamePlaceholder")}
          disabled={pending}
          onChange={(event) => setValue(event.target.value)}
        />
        {tag && <p className="text-muted-foreground font-mono text-xs">{tag.code}</p>}
      </form>
    </Modal>
  );
}

export function StandTagsCard({
  enterpriseId,
  enterpriseName,
  scannable,
  onScannableChange,
}: {
  enterpriseId: number;
  enterpriseName: string;
  /** Staff decide which stands attendees can collect (`stand_scannable`). */
  scannable: boolean;
  onScannableChange?: (scannable: boolean) => void;
}) {
  const { t, language } = useLocale();
  const [tags, setTags] = useState<StandTag[] | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [linking, setLinking] = useState<{ enterpriseId: number; name: string } | null>(null);
  const [busy, setBusy] = useState<"nfc" | "qr" | "scannable" | number | null>(null);
  const [removing, setRemoving] = useState<StandTag | null>(null);
  const [labelling, setLabelling] = useState<StandTag | null>(null);
  const copy = useCopyToClipboard({ title: "standTagCopyCode", failure: "standTagCouldNotCopy" });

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

  useLiveReload(domainScope(SSE_TOPICS.SPONSORS), [EVENTS.DOMAIN_CHANGED], () => void load());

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
      // The API renders the printable SVG, the same file the staff zip export produces.
      await apiDownload(standQrSvgPath(enterpriseId, tag.id), `${tag.code}.svg`);
    } catch (err) {
      toast.error(apiErrorText(err, t, t("standQrCouldNotDownload")), t("standTagDownloadQr"));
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
        <>
          <Button
            type="button"
            variant="link"
            size="sm"
            className="px-0"
            disabled={busy !== null}
            onClick={() => setLinking({ enterpriseId, name: enterpriseName })}
          >
            {t("standTagLinkNfc")}
          </Button>
          <IconButton
            variant="ghost"
            size="icon-sm"
            label={t("standTagGenerateQr")}
            disabled={busy !== null}
            loading={busy === "qr"}
            onClick={() => void addQr()}
          >
            <QrCodeIcon aria-hidden="true" />
          </IconButton>
        </>
      }
    >
      {!scannable && (
        <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
          <p className="text-muted-foreground text-sm">{t("standNotScannableNotice")}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy !== null}
            loading={busy === "scannable"}
            onClick={() => void enableScanning()}
          >
            {t("standTurnOnScanning")}
          </Button>
        </div>
      )}
      <SectionRecords
        query={{ data: tags, error: loadError, refetch: load }}
        failure={t("standTagsCouldNotLoad")}
        empty={<EmptyState inline className="py-3" title={t("standTagsEmpty")} />}
      >
        {(rows) => (
          <RowList>
            {rows.map((tag) => (
              <div key={tag.id} className="flex min-w-0 items-center gap-3 py-3">
                {tag.kind === "qr" ? (
                  <div className="shrink-0 rounded-md border bg-white p-1">
                    <QRCodeSVG
                      value={companyTagLink(tag.code)}
                      title={`${enterpriseName} QR`}
                      level="Q"
                      marginSize={1}
                      bgColor="#ffffff"
                      fgColor="#000000"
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
                  {tag.label && <p className="truncate text-sm font-medium">{tag.label}</p>}
                  <div className="flex min-w-0 items-center gap-1">
                    <p className="truncate font-mono text-sm">{tag.code}</p>
                    <IconButton
                      variant="ghost"
                      size="icon-sm"
                      className="size-7"
                      label={t("standTagCopyCodeOf", { code: tag.label ?? tag.code })}
                      onClick={() => void copy(tag.code)}
                    >
                      <CopyIcon aria-hidden="true" className="size-4" />
                    </IconButton>
                  </div>
                  <p className="text-muted-foreground text-xs">
                    {formatEventDate(tag.createdAt, language, "date")}
                  </p>
                </div>
                <RowActions
                  actions={[
                    ...(tag.kind === "qr"
                      ? [
                          {
                            id: "download",
                            label: t("standTagDownloadQr"),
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
                      onSelect: () => setLabelling(tag),
                    },
                    {
                      id: "remove",
                      label: t("remove"),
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
      <TagLabelDialog
        enterpriseId={enterpriseId}
        tag={labelling}
        onOpenChange={(open) => {
          if (!open) setLabelling(null);
        }}
        onSaved={(saved) => {
          setTags((current) =>
            (current ?? []).map((item) => (item.id === saved.id ? saved : item)),
          );
          setLabelling(null);
        }}
      />
      <AlertModal
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null);
        }}
        title={t("standTagRemove")}
        description={removing?.kind === "qr" ? t("standTagRemoveQrDesc") : (removing?.code ?? "")}
        cancelLabel={t("cancel")}
        confirmLabel={t("remove")}
        destructive
        pending={removing !== null && busy === removing.id}
        onConfirm={confirmRemove}
      />
    </PageSection>
  );
}
