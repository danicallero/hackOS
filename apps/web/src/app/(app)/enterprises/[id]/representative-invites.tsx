"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { InlineConfirm } from "@/components/common/inline-confirm";
import { LoadFailure } from "@/components/common/load-failure";
import { Button } from "@/components/ui/button";
import { useCopyToClipboard } from "@/hooks/use-copy-to-clipboard";
import { api } from "@/lib/api";
import { apiErrorText } from "@/lib/api-error-text";
import { formatEventDate } from "@/lib/datetime";
import { useLocale } from "@/lib/i18n";
import { toast } from "@/lib/toast";

type Invite = { id: number; token: string; expiresAt: string; remainingRedeems: number };

/** H43 */
export function RepresentativeInvites({
  id,
  enterpriseId,
  atLimit,
}: {
  id?: string;
  enterpriseId: number;
  /** H43 */
  atLimit: boolean;
}) {
  const { t, language } = useLocale();
  const copy = useCopyToClipboard();
  const [links, setLinks] = useState<Invite[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<number | null>(null);
  const region = useRef<HTMLDivElement>(null);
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
    void refresh();
  }, [refresh]);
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
      setConfirming(null);
      await refresh();
      region.current?.focus();
    } catch (err) {
      toast.error(apiErrorText(err, t, t("couldNotWithdrawInviteLink")), t("withdrawLink"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div id={id} ref={region} tabIndex={-1} className="space-y-4 border-b pb-4 outline-none">
      <p className="text-muted-foreground text-sm">{t("representativeInviteLimit")}</p>
      {error ? (
        <LoadFailure title={t("couldNotLoadInvitations")} error={error} onRetry={() => refresh()} />
      ) : links?.length ? (
        <div className="divide-y divide-border/60">
          {links.map((link) => (
            <div key={link.id} className="space-y-2 py-3 first:pt-0 last:pb-0">
              <p className="break-all text-sm">{`${window.location.origin}/claim-account?token=${link.token}`}</p>
              <p className="text-muted-foreground text-sm">
                {t("representativeInviteDetails", {
                  date: formatEventDate(link.expiresAt, language, "date"),
                  count: link.remainingRedeems,
                })}
              </p>
              {confirming === link.id ? (
                <InlineConfirm
                  title={t("withdrawLinkTitle")}
                  description={t("withdrawLinkDesc")}
                  cancelLabel={t("cancel")}
                  confirmLabel={t("withdrawLink")}
                  destructive
                  pending={busy}
                  onCancel={() => setConfirming(null)}
                  onConfirm={() => void withdraw(link.id)}
                />
              ) : (
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      void copy(`${window.location.origin}/claim-account?token=${link.token}`)
                    }
                  >
                    {t("copyInviteLink")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => setConfirming(link.id)}
                  >
                    {t("withdrawLink")}
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      ) : null}
      <div className="space-y-2">
        <Button
          type="button"
          variant="outline"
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
  );
}
