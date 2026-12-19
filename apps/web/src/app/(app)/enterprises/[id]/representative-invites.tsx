"use client";

import { useCallback, useEffect, useState } from "react";
import { ContextualError } from "@/components/common/contextual-error";
import { Modal } from "@/components/common/modal";
import { Button } from "@/components/ui/button";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { ApiError, api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

type Invite = { id: number; token: string; expiresAt: string; remainingRedeems: number };

export function RepresentativeInvites({
  enterpriseId,
  atLimit,
}: {
  enterpriseId: number;
  /** H43: the company is at the representative limit the organisation set. */
  atLimit: boolean;
}) {
  const { t, language } = useLocale();
  const copy = useCopyToClipboard();
  const [open, setOpen] = useState(false);
  const [links, setLinks] = useState<Invite[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const base = `/api/enterprises/${enterpriseId}/invite-links`;
  const refresh = useCallback(async () => {
    try {
      setLinks(await api.get<Invite[]>(base));
      setError(null);
    } catch (err) {
      setError(err);
    }
  }, [base]);
  useEffect(() => {
    if (open) void refresh();
  }, [open, refresh]);
  async function create() {
    setBusy(true);
    try {
      await api.post(base);
      await refresh();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotCreateInviteLink")), t("createLink"));
    } finally {
      setBusy(false);
    }
  }
  async function withdraw(id: number) {
    setBusy(true);
    try {
      await api.post(`${base}/${id}/withdraw`);
      await refresh();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotWithdrawInviteLink")), t("withdrawLink"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Button type="button" variant="link" size="sm" className="px-0" onClick={() => setOpen(true)}>
        {t("inviteLink")}
      </Button>
      <Modal open={open} onOpenChange={setOpen} title={t("inviteLink")} size="sm">
        <div className="space-y-4">
          <p className="text-muted-foreground text-sm">{t("representativeInviteLimit")}</p>
          {error ? (
            <ContextualError
              message={apiErrorText(error, t, t("couldNotLoadInvitations"))}
              onRetry={
                !(error instanceof ApiError) || error.status === 429 || error.status >= 500
                  ? () => void refresh()
                  : undefined
              }
            />
          ) : (
            links?.map((link) => (
              <div key={link.id} className="space-y-2 border-b pb-3">
                <p className="break-all text-sm">{`${window.location.origin}/claim-account?token=${link.token}`}</p>
                <p className="text-muted-foreground text-sm">
                  {t("representativeInviteDetails", {
                    date: new Date(link.expiresAt).toLocaleDateString(language),
                    count: link.remainingRedeems,
                  })}
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void copy(`${window.location.origin}/claim-account?token=${link.token}`)
                    }
                  >
                    {t("copyInviteLink")}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busy}
                    onClick={() => void withdraw(link.id)}
                  >
                    {t("withdrawLink")}
                  </Button>
                </div>
              </div>
            ))
          )}
          <div className="space-y-2">
            <Button
              type="button"
              disabled={busy || atLimit || links === null || !!error}
              aria-describedby={atLimit ? "representative-limit-reason" : undefined}
              onClick={() => void create()}
            >
              {t("createLink")}
            </Button>
            {atLimit && (
              <p id="representative-limit-reason" className="text-muted-foreground text-sm">
                {t("representativeLimitReached")}
              </p>
            )}
          </div>
        </div>
      </Modal>
    </>
  );
}
