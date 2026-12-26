"use client";

import type { Language } from "@hackos/shared/locale";
import { useState } from "react";
import { AlertModal } from "@/components/common/alert-modal";
import { PageSection } from "@/components/common/page-section";
import { Property, PropertyList } from "@/components/common/property-list";
import { Button } from "@/components/ui/button";
import { formatDurationMinutes, formatEventDate } from "@/lib/datetime";
import { type Translate, useLocale } from "@/lib/i18n";
import { type QueueDraw, redrawQueues } from "@/lib/queue";
import { showErrorToast, toast } from "@/lib/toast";

/** H29: when a queue ends if every presentation takes the configured time. */
export function queueEnd(
  queue: QueueDraw["queues"][number],
  t: Translate,
  language: Language,
): string {
  return queue.finishesAt
    ? t("queueDrawEndsAt", { time: formatEventDate(queue.finishesAt, language, "clock") })
    : t("queueDrawLasts", { duration: formatDurationMinutes(Math.round(queue.minutes), t) });
}

/** H29: how the last draw went, only while it can still be repeated. */
export function QueueDrawResult({
  draw,
  onChanged,
}: {
  draw: QueueDraw;
  onChanged: () => Promise<void>;
}) {
  const { t } = useLocale();
  const [confirming, setConfirming] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const { asked, met } = draw.wishes;
  const teams = (count: number) =>
    count === 0 ? t("queueDrawNone") : `${count} ${t(count === 1 ? "teamLabel" : "teamsLabel")}`;

  async function drawAgain() {
    setDrawing(true);
    try {
      await redrawQueues(draw.id);
      toast.success(t("queueDrawDone"), { compactTitle: t("queueDrawAgain") });
    } catch (err) {
      showErrorToast(err, t("queueDrawFailed"), { compactTitle: t("queueDrawAgain") });
    } finally {
      // A refusal means that the draw on screen is out of date.
      await onChanged();
      setConfirming(false);
      setDrawing(false);
    }
  }

  return (
    <PageSection
      prominent
      title={t("queueDrawTitle")}
      action={
        <Button variant="outline" disabled={drawing} onClick={() => setConfirming(true)}>
          {t("queueDrawAgain")}
        </Button>
      }
    >
      <PropertyList title={t("queueDrawTitle")}>
        <Property label={t("queueDrawWishes")}>
          {asked === 0 ? t("queueDrawNoWishes") : t("queueDrawWishesValue", { met, asked })}
        </Property>
        <Property label={t("queueDrawTight")} hint={t("queueDrawTightHint")}>
          {teams(draw.tightTeams)}
        </Property>
        <Property label={t("queueDrawLongWait")} hint={t("queueDrawLongWaitHint")}>
          {teams(draw.longWaitTeams)}
        </Property>
      </PropertyList>
      <AlertModal
        open={confirming}
        onOpenChange={(open) => {
          if (!open && !drawing) setConfirming(false);
        }}
        title={t("queueDrawAgainTitle")}
        description={t("queueDrawAgainDescription")}
        cancelLabel={t("cancel")}
        confirmLabel={t("queueDrawAgain")}
        destructive
        pending={drawing}
        onConfirm={() => void drawAgain()}
      />
    </PageSection>
  );
}
